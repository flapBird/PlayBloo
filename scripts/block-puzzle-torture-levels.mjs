// Walkthrough generator for Block Puzzle Torture (game slug block-puzzle-torture).
//
// The developer's build embeds its puzzle data and the level-number → board
// logic in the page itself, so every player gets the same board for a given
// level and the solution can be reconstructed offline instead of hand-tested.
// This script downloads the current build, replays that logic for the opening
// levels and writes the result into game_levels — the same rows the
// "Levels / Walkthrough" tab in the admin edits, so nothing here needs a
// deployment.
//
//   node scripts/block-puzzle-torture-levels.mjs
//       Check only: report which levels differ from the last published set.
//   node scripts/block-puzzle-torture-levels.mjs --publish
//       Write the levels that changed, then revalidate the game's pages.
//   node scripts/block-puzzle-torture-levels.mjs --accept-logic --publish
//       Only after reading the printed diff when the game's code changed.
//
//   --levels N      how many levels to cover (default 18, the fixed ramp)
//   --show N        print the title, description and HTML of level N, then stop
//   --no-revalidate skip the revalidation call after --publish
//
// The developer ships several builds a day. Re-run the check whenever the
// game page is touched: a level whose board moved is reported as changed and
// regenerated, which keeps the published answers true.
//
// What runs: only the puzzle section of the game script (between two marker
// comments), four random-number helpers and the colour table, and only when
// their SHA-256 matches block-puzzle-torture-levels.state.json — a build that
// edits that code stops the run and prints a diff to read first. The code runs
// in a vm context with no access to Node and with code generation disabled.
// The HTML on the level pages is written by renderLevel() from plain data.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const GAME_SLUG = "block-puzzle-torture";
const GAME_TITLE = "Block Puzzle Torture";
const GAME_URL = "https://aaffffffffff123-lang.github.io/block-puzzle/";
const SITE_URL = "https://playbloo.net";
const DEFAULT_LEVELS = 18;
const STATE_FILE = fileURLToPath(new URL("block-puzzle-torture-levels.state.json", import.meta.url));
const CACHE_DIR = join(tmpdir(), "playbloo-block-puzzle-torture");
const LOGIC_FILE = join(CACHE_DIR, "logic.js");
const LOGIC_CANDIDATE = join(CACHE_DIR, "logic.new.js");

const COLOR_NAMES = {
  "#ff5a48": "red", "#ff9a2e": "orange", "#ffcd30": "yellow", "#a2d83a": "lime", "#3fc868": "green",
  "#1dbfae": "teal", "#36b2f2": "sky blue", "#4a78ff": "blue", "#7c66f2": "violet", "#bb68f0": "purple",
  "#ff5cad": "pink", "#d9365f": "crimson",
};

// ---------- arguments and environment ----------

function parseArgs(argv) {
  const options = { publish: false, acceptLogic: false, revalidate: true, levels: DEFAULT_LEVELS, show: 0 };
  for (let index = 0; index < argv.length; index++) {
    const argument = argv[index];
    if (argument === "--publish") options.publish = true;
    else if (argument === "--accept-logic") options.acceptLogic = true;
    else if (argument === "--no-revalidate") options.revalidate = false;
    else if (argument === "--show") {
      const value = Number(argv[++index]);
      if (!Number.isInteger(value) || value < 1) throw new Error("--show takes a level number.");
      options.show = value;
    } else if (argument === "--levels") {
      const value = Number(argv[++index]);
      if (!Number.isInteger(value) || value < 1 || value > 300) throw new Error("--levels takes a number from 1 to 300.");
      options.levels = value;
    } else throw new Error(`Unknown argument: ${argument}`);
  }
  return options;
}

const envFromFile = {};
for (const file of [".env", ".env.local"]) {
  try {
    const text = readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
    for (const line of text.split("\n")) {
      const match = line.match(/^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
      if (match && !(match[1] in envFromFile)) envFromFile[match[1]] = match[2].replace(/^["']|["']$/g, "");
    }
  } catch (error) {
    if (error.code !== "ENOENT") console.warn(`Ignoring ${file}: ${error.message}`);
  }
}

function readState() {
  try {
    return JSON.parse(readFileSync(STATE_FILE, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return { logicHash: "", levels: {} };
    throw error;
  }
}

function writeState(state) {
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
}

// The write below must not be left half-done by a flaky connection, so every
// network call gets a second and third attempt before it is treated as failed.
async function withRetry(label, attempt) {
  for (let round = 1; ; round++) {
    try {
      return await attempt();
    } catch (error) {
      if (round >= 3) throw new Error(`${label} failed three times: ${error.message}`);
      console.warn(`${label} failed (${error.message}); retrying.`);
      await new Promise((resolve) => setTimeout(resolve, 2000 * round));
    }
  }
}

// ---------- the build ----------

async function fetchBuild() {
  // GitHub Pages caches for ten minutes; the query string only bypasses that.
  const response = await withRetry("Downloading the game build", () => fetch(`${GAME_URL}?t=${Date.now()}`, {
    headers: { "user-agent": "PlayBloo walkthrough generator", "cache-control": "no-cache" },
    signal: AbortSignal.timeout(30_000),
  }));
  if (!response.ok) throw new Error(`Could not download the game build (HTTP ${response.status}).`);
  return { html: await response.text(), lastModified: response.headers.get("last-modified") || "" };
}

function extractLogic(html) {
  const line = (pattern, label) => {
    const match = html.match(pattern);
    if (!match) throw new Error(`The game script no longer contains ${label}; read the new build before publishing.`);
    return match[0];
  };
  const helpers = [
    line(/^const clamp = .*$/m, "clamp"),
    line(/^const DIRS4 = .*$/m, "DIRS4"),
    line(/^function rngFrom\(seed\) .*$/m, "rngFrom"),
    line(/^function hash32\(n\) .*$/m, "hash32"),
    line(/^function shuffled\(arr, r\) .*$/m, "shuffled"),
  ].join("\n");
  const start = html.indexOf("/* ---------- 1. puzzle data ---------- */");
  const end = html.indexOf("/* ---------- 0b. three.js helpers ---------- */");
  if (start === -1 || end === -1 || end <= start) throw new Error("The puzzle section of the game script moved; read the new build before publishing.");
  const cast = line(/function createLevelCast\(L\) \{[\s\S]*?\n\}/, "createLevelCast");
  const puzzles = html.match(/window\.__PUZZLES__=(\[[\s\S]*?\]);<\/script>/);
  if (!puzzles) throw new Error("The game script no longer embeds its puzzle data.");
  return {
    // createLevelCast is replayed by cast() below rather than evaluated (it
    // builds 3D models), so its text is part of what a change to the logic means.
    text: `${helpers}\n${line(/^const PALETTE = \[.*$/m, "PALETTE")}\n${html.slice(start, end)}\n${cast}\n`,
    puzzles: JSON.parse(puzzles[1]),
  };
}

function loadPuzzleApi(logic) {
  const context = vm.createContext({ window: { __PUZZLES__: logic.puzzles } }, { codeGeneration: { strings: false, wasm: false } });
  return vm.runInContext(
    `"use strict";\n${logic.text}\n;({ TIERS, RAMP, PALETTE, tierOf, levelSpec, buildPuzzle, splitBySeam, normCells, rngFrom, shuffled, solveTiling, solverUnit })`,
    context,
    { timeout: 20_000 },
  );
}

// Mirrors createLevelCast(): a colour rotation, the shuffle that fixes floor
// order, then one draw per piece for its face seed (consumed, not used).
function cast(api, level) {
  const spec = api.levelSpec(level);
  const puzzle = api.buildPuzzle(spec);
  const random = api.rngFrom(spec.seed ^ 0x5bd1e995);
  const first = Math.floor(random() * api.PALETTE.length);
  const rotation = api.PALETTE.map((_, index) => (first + index * 5) % api.PALETTE.length);
  const order = api.shuffled(puzzle.pieces, random);
  order.forEach(() => random());
  const blocks = order.map((piece, index) => ({
    cells: piece.cells,
    w: piece.w,
    h: piece.h,
    sol: piece.sol || null,
    mod: piece.mod || null,
    color: api.PALETTE[rotation[index % rotation.length]],
  }));
  for (const block of blocks) if (!COLOR_NAMES[block.color]) throw new Error(`Unknown block colour ${block.color}; add it to COLOR_NAMES.`);
  return { level, tier: spec.tier, n: puzzle.n, cuts: puzzle.cuts || 0, blocks };
}

// ---------- solving ----------

const key = (x, y) => `${x},${y}`;

// Lays out the intended solution. Every kept part is its own piece after the
// cut, so its cells are normalised before they go to their target.
function solve(api, board) {
  const { n } = board;
  const grid = Array.from({ length: n }, () => Array(n).fill(null));
  let valid = true;
  const place = (blockIndex, cells, origin, part) => {
    for (const [x, y] of cells) {
      const gx = x + origin.x;
      const gy = y + origin.y;
      if (gx < 0 || gy < 0 || gx >= n || gy >= n || grid[gy][gx]) return false;
      grid[gy][gx] = { blockIndex, part };
    }
    return true;
  };
  board.blocks.forEach((block, blockIndex) => {
    if (!block.mod) {
      if (block.sol) valid = place(blockIndex, block.cells, block.sol, null) && valid;
      return;
    }
    for (const side of api.splitBySeam(block.cells, block.mod.seam.axis, block.mod.seam.k)) {
      const target = block.mod.keep[side.side];
      if (target) valid = place(blockIndex, api.normCells(side.cells).cells, target, side.side) && valid;
    }
  });
  if (grid.some((row) => row.some((cell) => !cell))) valid = false;
  return { grid, valid };
}

function checkLevel(api, board, solution) {
  const problems = [];
  if (!solution.valid) problems.push("the intended placements do not tile the tray");
  const decoys = board.blocks.filter((block) => !block.sol && !block.mod).length;
  if (decoys !== api.TIERS[board.tier].left) problems.push(`expected ${api.TIERS[board.tier].left} spare blocks, found ${decoys}`);
  const cutBlocks = board.blocks.filter((block) => block.mod).length;
  if (cutBlocks !== board.cuts) problems.push(`board allows ${board.cuts} cut(s) but ${cutBlocks} block(s) need one`);
  if (board.cuts) {
    // The game only ships a cut board when whole blocks cannot fill the tray.
    const units = board.blocks.map((block) => api.solverUnit(block.cells, block.w, block.h, false));
    if (api.solveTiling(board.n, null, units, 0, 300_000).ok) problems.push("the tray can be filled without cutting");
  }
  return problems;
}

// ---------- describing ----------

const letterOf = (index) => String.fromCharCode(65 + index);
const count = (amount, noun) => `${amount} ${noun}${amount === 1 ? "" : "s"}`;
const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

function joinList(items) {
  if (items.length <= 1) return items[0] || "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

function positionWords(origin, w, h, n) {
  const vertical = origin.y === 0 ? (origin.y + h === n ? "full" : "top") : origin.y + h === n ? "bottom" : "middle";
  const horizontal = origin.x === 0 ? (origin.x + w === n ? "full" : "left") : origin.x + w === n ? "right" : "middle";
  if (vertical === "full" && horizontal === "full") return "it fills the whole tray";
  if (vertical === "full") return horizontal === "left" ? "along the left edge" : horizontal === "right" ? "along the right edge" : "down the middle of the tray";
  if (horizontal === "full") return vertical === "top" ? "along the top edge" : vertical === "bottom" ? "along the bottom edge" : "across the middle of the tray";
  if (vertical === "top" && horizontal === "left") return "in the top-left corner";
  if (vertical === "top" && horizontal === "right") return "in the top-right corner";
  if (vertical === "bottom" && horizontal === "left") return "in the bottom-left corner";
  if (vertical === "bottom" && horizontal === "right") return "in the bottom-right corner";
  if (vertical === "top") return "along the top edge";
  if (vertical === "bottom") return "along the bottom edge";
  if (horizontal === "left") return "against the left edge";
  if (horizontal === "right") return "against the right edge";
  return "in the middle of the tray";
}

function shapeWords(block) {
  const area = block.cells.length;
  if (block.w === block.h && area === block.w * block.h) return block.w === 1 ? "single square" : `${block.w}x${block.h} square`;
  if (area === block.w * block.h) return `${block.w}x${block.h} rectangle`;
  if (block.w === 1 || block.h === 1) return "straight bar";
  return "piece";
}

// One record per block, in floor order, saying what the player does with it.
function describe(api, board) {
  const sideWord = (seam, side) => (seam.axis === "v" ? (side === 0 ? "left" : "right") : side === 0 ? "top" : "bottom");
  return board.blocks.map((block, index) => {
    const base = {
      index,
      letter: letterOf(index),
      hex: block.color,
      color: COLOR_NAMES[block.color],
      area: block.cells.length,
      shape: shapeWords(block),
      role: "bin",
    };
    if (!block.mod) {
      return block.sol ? { ...base, role: "tray", position: positionWords(block.sol, block.w, block.h, board.n) } : base;
    }
    const seam = block.mod.seam;
    const kept = [];
    for (const side of api.splitBySeam(block.cells, seam.axis, seam.k)) {
      const target = block.mod.keep[side.side];
      if (!target) continue;
      const cells = api.normCells(side.cells).cells;
      const width = Math.max(...cells.map(([x]) => x)) + 1;
      const height = Math.max(...cells.map(([, y]) => y)) + 1;
      kept.push({ side: side.side, area: cells.length, position: positionWords(target, width, height, board.n) });
    }
    const keptArea = kept.reduce((sum, part) => sum + part.area, 0);
    return {
      ...base,
      role: "cut",
      axis: seam.axis,
      after: seam.k,
      kept,
      offcut: block.cells.length - keptArea,
      sideWord: (side) => sideWord(seam, side),
    };
  });
}

function stepList(rows) {
  const label = (row) => `${row.color} ${row.shape} (${row.letter})`;
  const steps = [];
  rows.filter((row) => row.role === "tray").sort((a, b) => b.area - a.area)
    .forEach((row) => steps.push(`Place the ${label(row)} ${row.position}.`));
  for (const row of rows.filter((item) => item.role === "cut")) {
    const line = row.axis === "v"
      ? `straight down the block, just after its column ${row.after} (counting from the left)`
      : `straight across the block, just below its row ${row.after} (counting from the top)`;
    if (row.kept.length === 1) {
      const kept = row.kept[0];
      steps.push(`Cut the ${label(row)}: drag the scissors ${line}. Keep the ${row.sideWord(kept.side)} part (${count(kept.area, "square")}) and place it ${kept.position}.`);
    } else {
      const targets = row.kept.map((kept) => `the ${row.sideWord(kept.side)} part (${count(kept.area, "square")}) goes ${kept.position}`);
      steps.push(`Cut the ${label(row)}: drag the scissors ${line}. ${capitalize(joinList(targets))}.`);
    }
  }
  const discards = [
    ...rows.filter((row) => row.role === "bin").map((row) => `the ${label(row)}`),
    ...rows.filter((row) => row.role === "cut" && row.offcut > 0).map((row) => `the ${row.offcut}-square offcut from ${row.letter}`),
  ];
  if (discards.length) steps.push(`Drop ${joinList(discards)} in the bin.`);
  return steps;
}

function introduction(board, buildDate) {
  const fit = board.blocks.filter((block) => block.sol || block.mod).length;
  const spares = board.blocks.length - fit;
  const cuts = board.cuts === 0 ? "no scissors" : board.cuts === 1 ? "one scissors cut" : "two scissors cuts";
  const offcutNote = board.cuts ? `, and cutting leaves ${board.cuts === 1 ? "an offcut" : "offcuts"} for the bin as well` : "";
  return `Level ${board.level} of ${GAME_TITLE} is a ${board.n}x${board.n} board with ${cuts}. `
    + `${count(fit, "block")} fill${fit === 1 ? "s" : ""} the tray and ${count(spares, "spare block")} ${spares === 1 ? "goes" : "go"} straight to the bin${offcutNote}. `
    + "The picture shows where every block goes; each one has a letter here, so find it by colour. "
    + `These positions match the developer's build of ${buildDate} — the game is updated often, so restart the board if yours looks different.`;
}

function metaDescription(board, rows) {
  if (!board.cuts) {
    const placed = rows.filter((row) => row.role === "tray").map((row) => row.color);
    const binned = rows.filter((row) => row.role === "bin").map((row) => row.color);
    const text = `${GAME_TITLE} Level ${board.level} solution: ${joinList(placed)} in the tray, ${joinList(binned)} in the bin. No scissors on this ${board.n}x${board.n} board.`;
    return text.length <= 160 ? text : `${GAME_TITLE} Level ${board.level} solution with a diagram of where every block goes and which ones go in the bin.`;
  }
  const cut = rows.filter((row) => row.role === "cut").map((row) => row.color);
  const text = `${GAME_TITLE} Level ${board.level} solution: which blocks go where and where to cut the ${joinList(cut)} block, with a diagram. ${board.n}x${board.n} board, ${count(board.cuts, "cut")}.`;
  return text.length <= 160 ? text : `${GAME_TITLE} Level ${board.level} walkthrough: every placement and the cut, with a diagram.`;
}

// ---------- rendering ----------

const escapeHtml = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function traySvg(board, solution) {
  const size = 36;
  const length = board.n * size;
  const alt = `Finished tray for level ${board.level}`;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${length} ${length}" width="${length}" height="${length}" role="img" aria-label="${escapeHtml(alt)}" shape-rendering="crispEdges">`;
  solution.grid.forEach((row, y) => row.forEach((cell, x) => {
    const ink = luminance(board.blocks[cell.blockIndex].color) > 0.45 ? "#18181b" : "#ffffff";
    svg += `<rect x="${x * size}" y="${y * size}" width="${size}" height="${size}" fill="${board.blocks[cell.blockIndex].color}"/>`
      + `<text x="${x * size + size / 2}" y="${y * size + size / 2}" dy="0.36em" text-anchor="middle" font-family="system-ui, sans-serif" font-size="16" font-weight="700" fill="${ink}">${letterOf(cell.blockIndex)}</text>`;
  }));
  svg += `<path d="M0.75 0.75H${length - 0.75}V${length - 0.75}H0.75Z" fill="none" stroke="#52525b" stroke-width="1.5"/></svg>`;
  return svg;
}

// The block as it lies on the floor, with the cut as a dashed line and the
// offcut faded. The caption beside it carries the words.
function blockSvg(block, row) {
  const size = 22;
  const width = block.w * size;
  const height = block.h * size;
  const offcut = new Set();
  if (block.mod) {
    for (const [x, y] of block.cells) {
      const farSide = block.mod.seam.axis === "v" ? x >= block.mod.seam.k : y >= block.mod.seam.k;
      if (!block.mod.keep[farSide ? 1 : 0]) offcut.add(key(x, y));
    }
  }
  const alt = `${row.color} block ${row.letter}, ${count(block.cells.length, "square")}`;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeHtml(alt)}" shape-rendering="crispEdges">`;
  for (const [x, y] of block.cells) {
    const left = x * size;
    const top = y * size;
    const isOffcut = offcut.has(key(x, y));
    svg += `<rect x="${left}" y="${top}" width="${size}" height="${size}" fill="${row.hex}" fill-opacity="${isOffcut ? 0.28 : 1}" stroke="#ffffff" stroke-width="1"/>`;
    if (isOffcut) {
      svg += `<path d="M${left + 5} ${top + 5}l${size - 10} ${size - 10}M${left + size - 5} ${top + 5}l${-(size - 10)} ${size - 10}" stroke="#3f3f46" stroke-width="1.6" fill="none"/>`;
    }
  }
  if (block.mod) {
    const at = block.mod.seam.k * size;
    const line = block.mod.seam.axis === "v" ? `M${at} 0V${height}` : `M0 ${at}H${width}`;
    svg += `<path d="${line}" stroke="#18181b" stroke-width="2" stroke-dasharray="5 3.5" fill="none"/>`;
  }
  svg += "</svg>";
  return svg;
}

// The level page injects this markup into a block that preserves whitespace,
// so it is emitted without line breaks or indentation between tags.
function renderLevel(board, solution, rows, steps, buildDate) {
  const card = (svg, caption) => `<div style="display:flex;gap:10px;align-items:center">${svg}<div style="font-size:13px;line-height:1.4;max-width:170px">${caption}</div></div>`;
  const trayCard = card(traySvg(board, solution), "<b>The finished tray</b><br/>Letters match the blocks below");
  const blockCards = rows.map((row) => {
    let action;
    if (row.role === "tray") action = `Place ${row.position}.`;
    else if (row.role === "bin") action = "Goes straight in the bin.";
    else if (row.kept.length === 1) action = `Cut on the dashed line and keep the ${row.sideWord(row.kept[0].side)} part.`;
    else action = "Cut on the dashed line; both halves are used.";
    return card(blockSvg(board.blocks[row.index], row), `<b>${row.letter}</b> · ${row.color}, ${count(row.area, "square")}<br/>${action}`);
  });
  const cards = `<div style="display:flex;flex-wrap:wrap;gap:14px 22px;align-items:flex-start;margin:12px 0 20px">${trayCard}${blockCards.join("")}</div>`;
  const list = `<h3>Step by step</h3><ol>${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol>`;
  const closing = `<p>When the tray is full, the floor still has to be emptied before the level clears. <a href="${SITE_URL}/game/${GAME_SLUG}">Play ${GAME_TITLE}</a> or pick another level from the walkthroughs list.</p>`;
  return `<p>${escapeHtml(introduction(board, buildDate))}</p>${cards}${list}${closing}`;
}

// ---------- database ----------

function database(env) {
  const base = env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!base || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required from .env.local.");
  const headers = { apikey: key, Authorization: `Bearer ${key}` };
  const request = (path, options = {}) => withRetry(`Database ${options.method || "GET"} ${path.split("?")[0]}`, async () => {
    const response = await fetch(`${base}/rest/v1/${path}`, {
      ...options,
      headers: { ...headers, ...(options.headers || {}) },
      signal: AbortSignal.timeout(30_000),
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`Database request failed (${response.status}): ${text.slice(0, 300)}`);
    return text ? JSON.parse(text) : null;
  });
  return { request };
}

function publishedRows(db, gameId, maxLevel) {
  return db.request(`game_levels?select=level_number,slug,title,meta_title,meta_description,content,is_published&game_id=eq.${gameId}&level_number=lte.${maxLevel}&order=level_number.asc`);
}

function saveRows(db, gameId, rows) {
  return db.request("game_levels?on_conflict=game_id,level_number", {
    method: "POST",
    headers: { "Content-Type": "application/json", Prefer: "resolution=merge-duplicates" },
    body: JSON.stringify(rows.map((row) => ({ game_id: gameId, ...row }))),
  });
}

// ---------- main ----------

const options = parseArgs(process.argv.slice(2));
const state = readState();
const build = await fetchBuild();
const logic = extractLogic(build.html);
const logicHash = createHash("sha256").update(logic.text).digest("hex");
mkdirSync(CACHE_DIR, { recursive: true });

if (logicHash !== state.logicHash) {
  console.error(`The game's puzzle code differs from the last reviewed build (game last modified: ${build.lastModified || "unknown"}).`);
  let previous = null;
  try {
    previous = readFileSync(LOGIC_FILE, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  writeFileSync(LOGIC_CANDIDATE, logic.text);
  if (previous !== null) {
    try {
      console.error(execFileSync("diff", ["-u", LOGIC_FILE, LOGIC_CANDIDATE], { encoding: "utf8" }));
    } catch (error) {
      console.error(error.stdout || error.message);
    }
  } else {
    console.error(`No earlier copy to compare with. Read the puzzle code at ${LOGIC_CANDIDATE} (${logic.text.length} characters).`);
  }
  if (!options.acceptLogic) {
    console.error("Nothing was run or written. Read the change, then re-run with --accept-logic if it is benign.");
    process.exit(1);
  }
  console.error("--accept-logic given: the new puzzle code will run.");
}
writeFileSync(LOGIC_FILE, logic.text);

const api = loadPuzzleApi(logic);
const buildDate = build.lastModified
  ? new Date(build.lastModified).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
  : "the current build";

const levels = [];
for (let level = 1; level <= options.levels; level++) {
  const board = cast(api, level);
  const solution = solve(api, board);
  const problems = checkLevel(api, board, solution);
  if (problems.length) throw new Error(`Level ${level} failed its checks: ${problems.join("; ")}. Nothing was written.`);
  const rows = describe(api, board);
  const steps = stepList(rows);
  levels.push({
    level,
    board,
    steps,
    fingerprint: createHash("sha256").update(JSON.stringify({ board, grid: solution.grid })).digest("hex"),
    row: {
      level_number: level,
      title: `${GAME_TITLE} Level ${level} Walkthrough`,
      slug: `${GAME_SLUG}-level-${level}`,
      meta_title: `${GAME_TITLE} Level ${level} Walkthrough`,
      meta_description: metaDescription(board, rows),
      content: renderLevel(board, solution, rows, steps, buildDate),
      is_published: true,
    },
  });
}

const shown = levels.find((entry) => entry.level === options.show);
if (shown) {
  console.log(JSON.stringify({ title: shown.row.title, slug: shown.row.slug, meta_title: shown.row.meta_title, meta_description: shown.row.meta_description, content: shown.row.content }, null, 1));
  process.exit(0);
}

const db = database({ ...envFromFile, ...process.env });
const [game] = await db.request(`games?select=id&slug=eq.${GAME_SLUG}`);
if (!game) throw new Error(`Game ${GAME_SLUG} is not in the database.`);
const existing = new Map((await publishedRows(db, game.id, options.levels)).map((row) => [row.level_number, row]));

// A row is rewritten only when the published text differs from what this build
// generates, so an unchanged level keeps its update time in the sitemap.
const isPublished = (entry) => {
  const row = existing.get(entry.level);
  return Boolean(row) && row.is_published && ["title", "meta_title", "meta_description", "content"].every((field) => row[field] === entry.row[field]);
};
const toWrite = levels.filter((entry) => !isPublished(entry));
const moved = levels.filter((entry) => state.levels[entry.level] && state.levels[entry.level] !== entry.fingerprint);

console.log(`Build: ${build.lastModified || "unknown"} | logic ${logicHash.slice(0, 12)} | ${levels.length} levels reconstructed and verified.`);
console.log(`Published and current: ${levels.length - toWrite.length} | to write: ${toWrite.length} (new: ${toWrite.filter((entry) => !existing.get(entry.level)).length}) | boards moved since last run: ${moved.length}`);
for (const entry of toWrite) {
  console.log(`  Level ${entry.level} (${entry.board.n}x${entry.board.n}, ${count(entry.board.cuts, "cut")}): ${entry.steps.join(" ")}`);
}
for (const entry of moved) {
  console.log(`  Level ${entry.level}: the board changed since the last run and was regenerated.`);
}

const nextState = {
  logicHash,
  build: build.lastModified || "",
  levels: Object.fromEntries(levels.map((entry) => [entry.level, entry.fingerprint])),
};
if (!toWrite.length) {
  // A new Last-Modified header alone does not change the reviewed baseline.
  if (state.logicHash !== logicHash || !isDeepStrictEqual(state.levels, nextState.levels)) {
    writeState(nextState);
  }
  process.exit(0);
}
if (!options.publish) {
  console.log("Check only. Re-run with --publish to write the levels above.");
  process.exit(0);
}

await saveRows(db, game.id, toWrite.map((entry) => ({ ...entry.row, updated_at: new Date().toISOString() })));
writeState(nextState);
console.log(`Wrote ${count(toWrite.length, "level")} to game_levels.`);
if (options.revalidate) {
  execFileSync(process.execPath, [fileURLToPath(new URL("revalidate-site.mjs", import.meta.url)), "--games", GAME_SLUG, "--now"], { stdio: "inherit" });
} else {
  console.log(`Revalidate when ready: node scripts/revalidate-site.mjs --games ${GAME_SLUG} --now`);
}
