// Delete incremental-cache entries of old build IDs from the R2 bucket.
//
// Every deploy uploads the whole cache under a new build ID namespace
// (`incremental-cache/<buildId>/<hash>.{cache,fetch}`), and the runtime only
// reads the deployed build ID. Nothing ever deletes the old namespaces, so
// each deploy leaves a full cache worth (~450 MB) of dead objects behind.
// This script purges stale `incremental-cache/` prefixes, keeping the build ID
// of the local `.open-next/cache` output plus the most recently written old
// namespace (rollback safety: rolling back to the previous deployment must
// find its cache warm, not trigger a full cold render; adjust with
// CLEANUP_KEEP_OLD_BUILDS). It runs as part of
// `npm run deploy:rclone`, after the new build has been populated and
// deployed, so the local build ID always matches the live deployment.
//
// Uses the same S3 credentials as the `--rclone` deploy path. Running it
// standalone is safe only when `.open-next` matches the deployed build; the
// script refuses to delete anything if the local build ID is missing from
// the bucket.
//
// Usage: node scripts/cleanup-r2-cache.mjs [--dry-run]

import { createHash, createHmac } from "node:crypto";
import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import rclone from "rclone.js";

// Standalone runs don't go through the OpenNext CLI, which is what loads
// .env* files for `deploy:rclone`; load the same files here. Real
// environment variables keep precedence (process.loadEnvFile never
// overwrites values that are already set).
for (const file of [".env", ".env.local"]) {
  try {
    process.loadEnvFile(file);
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`Ignoring ${file}: ${error.message}`);
  }
}

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || "9727dd6591b71bd19b539eb94ee91e78";
const BUCKET = process.env.R2_BUCKET_NAME || "playbloo-next-cache";
const CACHE_DIR = process.env.OPEN_NEXT_CACHE_DIR || ".open-next/cache";
const PREFIX = "incremental-cache";
const DRY_RUN = process.argv.includes("--dry-run");

// AWS SigV4 signing for GET requests against the R2 S3 endpoint (path-style,
// service "s3", region "auto" — R2's fixed region).
function awsV4Sign({ method, path, query, host, amzDate, accessKey, secretKey }) {
  // RFC 3986 strict encoding: encodeURIComponent leaves !~*'() unescaped.
  const encode = (value) =>
    encodeURIComponent(String(value)).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  const canonicalQuery = Object.entries(query)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, value]) => `${encode(key)}=${encode(value)}`)
    .join("&");
  const canonicalRequest = [
    method,
    path,
    canonicalQuery,
    `host:${host}`,
    "x-amz-content-sha256:UNSIGNED-PAYLOAD",
    `x-amz-date:${amzDate}`,
    "",
    "host;x-amz-content-sha256;x-amz-date",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const dateStamp = amzDate.slice(0, 8);
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    `${dateStamp}/auto/s3/aws4_request`,
    createHash("sha256").update(canonicalRequest).digest("hex"),
  ].join("\n");
  const hmac = (key, value) => createHmac("sha256", key).update(value).digest();
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${secretKey}`, dateStamp), "auto"), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  return {
    canonicalQuery,
    authorization:
      `AWS4-HMAC-SHA256 Credential=${accessKey}/${dateStamp}/auto/s3/aws4_request, ` +
      "SignedHeaders=host;x-amz-content-sha256;x-amz-date, " +
      `Signature=${signature}`,
  };
}

// Newest object mtime (epoch ms, 0 when empty) under a prefix, via direct
// paginated ListObjectsV2 requests. The stale-namespace ranking needs this,
// and going through rclone is not an option: asking rclone for object
// modtimes (`lsf --format t`, `lsjson`) makes it resolve ModTime with one
// sequential HEAD per object on the R2 S3 endpoint (confirmed with
// `--dump requests`: one HEAD per output line at ~1 s each over WAN), i.e.
// hours per ~8000-object namespace. That is what silently stalled the
// 2026-11-20 deploy cleanup for 10+ minutes. ListObjectsV2 responses carry
// LastModified inline, so a namespace scan is a handful of GETs here.
async function listNewestMtime({ accountId, bucket, accessKey, secretKey, prefix }) {
  const host = `${accountId}.r2.cloudflarestorage.com`;
  const fetchPage = async (query) => {
    const amzDate = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    const { canonicalQuery, authorization } = awsV4Sign({
      method: "GET",
      path: `/${bucket}`,
      query,
      host,
      amzDate,
      accessKey,
      secretKey,
    });
    const response = await fetch(`https://${host}/${bucket}?${canonicalQuery}`, {
      headers: { Authorization: authorization, "x-amz-content-sha256": "UNSIGNED-PAYLOAD", "x-amz-date": amzDate },
      signal: AbortSignal.timeout(30_000),
    });
    if (!response.ok) {
      throw new Error(`ListObjectsV2 ${response.status}: ${(await response.text()).slice(0, 300)}`);
    }
    return response.text();
  };

  const query = { "list-type": "2", "max-keys": "1000", prefix };
  let max = 0;
  for (let page = 0; page < 500; page++) {
    let xml;
    try {
      xml = await fetchPage(query);
    } catch {
      // One retry per page, mirroring the rclone run() helper: a stalled or
      // throttled request usually succeeds on a fresh attempt.
      xml = await fetchPage(query);
    }
    for (const block of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const mtime = Date.parse(/<LastModified>([^<]+)<\/LastModified>/.exec(block[1])?.[1] ?? "");
      if (Number.isFinite(mtime) && mtime > max) max = mtime;
    }
    if (!/<IsTruncated>true<\/IsTruncated>/.test(xml)) return max;
    const token = /<NextContinuationToken>([^<]+)<\/NextContinuationToken>/.exec(xml)?.[1];
    if (!token) throw new Error(`ListObjectsV2 truncated but no continuation token for ${prefix}`);
    query["continuation-token"] = token;
  }
  throw new Error(`ListObjectsV2 pagination did not terminate for ${prefix} (>500k keys?)`);
}

async function currentBuildId() {
  let entries;
  try {
    entries = await readdir(CACHE_DIR, { withFileTypes: true });
  } catch {
    throw new Error(`No OpenNext build found at ${CACHE_DIR}; run npm run build:cloudflare first`);
  }
  const ids = entries.filter((e) => e.isDirectory() && e.name !== "__fetch").map((e) => e.name);
  if (ids.length !== 1) {
    throw new Error(
      `Expected exactly one build ID directory in ${CACHE_DIR}, found: ${ids.join(", ") || "none"}`
    );
  }
  return ids[0];
}

async function main() {
  const accessKey = process.env.R2_ACCESS_KEY_ID;
  const secretKey = process.env.R2_SECRET_ACCESS_KEY;
  if (!accessKey || !secretKey) {
    throw new Error(
      "R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY must be provided (same credentials as the --rclone deploy path)"
    );
  }

  const buildId = await currentBuildId();

  // Mirror of the rclone config the OpenNext adapter writes for --rclone.
  const configDir = await mkdtemp(join(tmpdir(), "rclone-config-"));
  const configPath = join(configDir, "rclone.conf");
  await writeFile(
    configPath,
    `[r2]\ntype = s3\nprovider = Cloudflare\naccess_key_id = ${accessKey}\nsecret_access_key = ${secretKey}\nendpoint = https://${ACCOUNT_ID}.r2.cloudflarestorage.com\nacl = private\n`,
    { mode: 0o600 }
  );
  const env = { ...process.env, RCLONE_CONFIG: configPath };
  const remote = `r2:${BUCKET}`;

  // rclone.js's promise API rejects on any stderr output, even harmless
  // notices on successful runs, so resolve on exit code instead.
  // `s3-no-check-bucket`: the R2 token is scoped to Object Read & Write, and
  // rclone's bucket probe (CreateBucket idempotency check) is denied with 403
  // for write operations — the bucket always exists here.
  //
  // Every call logs its start and runs under a hard timeout with one retry:
  // a stalled S3 call used to hang the whole deploy with zero output
  // (2026-11-20: the build spun 10+ minutes on a stuck LIST and had to be
  // cancelled manually). Normal calls take seconds; listing gets 3 min and
  // purge 5 min — an order of magnitude of headroom, and even a double
  // timeout stays clear of the CI build timeout.
  const LIST_TIMEOUT_MS = 3 * 60 * 1000;
  const PURGE_TIMEOUT_MS = 5 * 60 * 1000;

  const runOnce = (command, target, flags, timeoutMs) =>
    new Promise((resolve, reject) => {
      const proc = rclone(command, target, { ...flags, "s3-no-check-bucket": true, env });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        proc.kill("SIGKILL");
        reject(new Error(`rclone ${command} ${target} timed out after ${Math.round(timeoutMs / 1000)}s`));
      }, timeoutMs);
      proc.stdout.on("data", (chunk) => (stdout += chunk));
      proc.stderr.on("data", (chunk) => (stderr += chunk));
      proc.on("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      proc.on("close", (code) => {
        clearTimeout(timer);
        if (code === 0) resolve(stdout);
        else
          reject(
            new Error(`rclone ${command} ${target} exited with code ${code}:\n${stderr.trim().slice(0, 500)}`)
          );
      });
    });

  const run = async (command, target, flags = {}) => {
    console.log(`rclone ${command} ${target}`);
    const timeoutMs = command === "purge" ? PURGE_TIMEOUT_MS : LIST_TIMEOUT_MS;
    try {
      return await runOnce(command, target, flags, timeoutMs);
    } catch (error) {
      // Only a hung call is worth retrying — a fresh process usually picks up
      // a working connection again. Other failures are real errors.
      if (!(error instanceof Error) || !error.message.includes("timed out")) throw error;
      console.warn(`rclone ${command} ${target} timed out after ${Math.round(timeoutMs / 1000)}s; retrying once`);
      return runOnce(command, target, flags, timeoutMs);
    }
  };

  try {
    const listing = (await run("lsf", `${remote}/${PREFIX}`, { "dirs-only": true }))
      .split("\n")
      .map((line) => line.replace(/\/$/, ""))
      .filter(Boolean);
    if (listing.length === 0) {
      console.log(`No ${PREFIX}/ entries in ${BUCKET}; nothing to clean up`);
      return;
    }
    if (!listing.includes(buildId)) {
      throw new Error(
        `Current build ${buildId} is not present in ${BUCKET} under ${PREFIX}/ — refusing to delete ` +
          `anything (check R2_BUCKET_NAME, and whether cache population ran)`
      );
    }
    const stale = listing.filter((id) => id !== buildId);
    if (stale.length === 0) {
      console.log(`Only the current build ${buildId} is cached in ${BUCKET}; nothing to clean up`);
      return;
    }

    // Keep the most recently written old namespace(s) so a rollback to the
    // previous deployment finds its cache warm. Rollback was the recovery path
    // for the 2026-11-18 cold-render 1102 incident; deleting everything but
    // the current build would turn any post-deploy rollback itself into a
    // full cold render. A namespace keeps receiving writes as long as some
    // deployed version reads it (runtime ISR revalidation), so its newest
    // object mtime identifies exactly the namespace a rollback would warm up.
    const KEEP_OLD_BUILDS = Number(process.env.CLEANUP_KEEP_OLD_BUILDS || 1);
    const newestMtime = new Map(
      await Promise.all(
        stale.map(async (id) => {
          console.log(`scanning ${PREFIX}/${id}/ for newest object mtime`);
          const max = await listNewestMtime({
            accountId: ACCOUNT_ID,
            bucket: BUCKET,
            accessKey,
            secretKey,
            prefix: `${PREFIX}/${id}/`,
          });
          return [id, max];
        })
      )
    );
    const keepOld = [...stale]
      .sort((a, b) => (newestMtime.get(b) ?? 0) - (newestMtime.get(a) ?? 0))
      .slice(0, KEEP_OLD_BUILDS);
    const toDelete = stale.filter((id) => !keepOld.includes(id));
    if (toDelete.length === 0) {
      console.log(
        `Keeping current build ${buildId} + ${stale.length} recent old build(s) (${stale.join(", ")}); nothing to clean up`
      );
      return;
    }
    if (keepOld.length > 0) {
      console.log(
        `Keeping current build ${buildId} + most recent old build ${keepOld.join(", ")} (rollback safety); purging the rest`
      );
    }

    // Prefixes are purged in parallel: on high-latency networks the sequential
    // loop needs the better part of an hour for ~90k objects, while R2
    // comfortably accepts a few hundred concurrent S3 requests.
    const PURGE_CONCURRENCY = 4;
    let next = 0;
    await Promise.all(
      Array.from({ length: Math.min(PURGE_CONCURRENCY, toDelete.length) }, async () => {
        while (next < toDelete.length) {
          const id = toDelete[next++];
          const size = (await run("size", `${remote}/${PREFIX}/${id}`)).trim();
          // rclone prints human-readable counts ("7.647k (7647)"); prefer the
          // exact count in parentheses over the rounded prefix.
          const objects =
            /Total objects:\s*[\d.]+k?\s*\((\d+)\)/.exec(size)?.[1] ??
            /Total objects:\s*(\d+)/.exec(size)?.[1] ??
            "?";
          const bytes = /Total size:\s*(.+)/.exec(size)?.[1] ?? "?";
          if (DRY_RUN) {
            console.log(`[dry-run] would purge ${PREFIX}/${id} (${objects} objects, ${bytes})`);
            continue;
          }
          await run("purge", `${remote}/${PREFIX}/${id}`, { transfers: 64 });
          console.log(`Purged ${PREFIX}/${id} (${objects} objects, ${bytes})`);
        }
      })
    );
    console.log(
      DRY_RUN
        ? `Dry run: ${toDelete.length} stale build(s) would be purged (kept old: ${keepOld.join(", ") || "none"})`
        : `Done: purged ${toDelete.length} stale build(s), kept ${buildId} + old ${keepOld.join(", ") || "none"}`
    );
  } finally {
    await rm(configDir, { recursive: true, force: true });
  }
}

await main();
