import type { GuideCover, GuideSection } from "./types";

// Hand-rolled validators for the admin guides API (no zod dependency — same
// convention as the games admin route). Every payload passes through here
// before touching Supabase, so both the form editor and the raw-JSON escape
// hatch produce identical, normalized rows.
//
// SEO length rule (AGENTS.md): the rendered <title> is `title + " | PlayBloo"`
// (11 chars) and must stay ≤ 60, so content titles are capped at 49; meta
// descriptions are capped at 160. Kept in one place so the admin API and any
// future import path enforce the same limits.

export const GUIDE_TITLE_MAX = 49;
export const GUIDE_DESCRIPTION_MAX = 160;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/;

export type ValidateResult<T> = { ok: true; value: T } | { ok: false; errors: string[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

class Errors {
  readonly list: string[] = [];
  add(message: string, field?: string) {
    this.list.push(field ? `${field}: ${message}` : message);
  }
}

function str(errors: Errors, value: unknown, field: string, opts: { max?: number; required?: boolean; slug?: boolean; date?: boolean } = {}): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (opts.required && !raw) errors.add("is required", field);
  if (opts.slug && raw && !SLUG_RE.test(raw)) errors.add("must be lowercase letters, digits and dashes", field);
  if (opts.date && raw && !DATE_RE.test(raw)) errors.add("must be YYYY-MM-DD (or an ISO timestamp)", field);
  if (opts.max && raw.length > opts.max) errors.add(`must be ≤ ${opts.max} characters (got ${raw.length})`, field);
  return raw;
}

function optStr(errors: Errors, value: unknown, field: string, max?: number): string | undefined {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return undefined;
  if (max && raw.length > max) errors.add(`must be ≤ ${max} characters (got ${raw.length})`, field);
  return raw;
}

function num(errors: Errors, value: unknown, field: string): number | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) errors.add("must be a number", field);
  return parsed;
}

function strList(errors: Errors, value: unknown, field: string): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    errors.add("must be an array of strings", field);
    return [];
  }
  return value.map((item) => item.trim()).filter(Boolean);
}

function enumValue<T extends string>(errors: Errors, value: unknown, field: string, allowed: readonly T[], fallback: T): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  if (value !== undefined && value !== null && value !== "") errors.add(`must be one of: ${allowed.join(", ")}`, field);
  return fallback;
}

function optEnum<T extends string>(errors: Errors, value: unknown, field: string, allowed: readonly T[]): T | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  errors.add(`must be one of: ${allowed.join(", ")}`, field);
  return undefined;
}

export function validateGuideCover(errors: Errors, value: unknown, field: string): GuideCover | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (!isRecord(value)) {
    errors.add("must be an object", field);
    return undefined;
  }
  const src = str(errors, value.src, `${field}.src`, { required: true });
  if (!src) return undefined;
  if (!/^https?:\/\//.test(src) && !src.startsWith("/images/")) {
    errors.add("must be an absolute https URL or a /images/… path", `${field}.src`);
  }
  return {
    src,
    alt: str(errors, value.alt, `${field}.alt`, { required: true }),
    credit: str(errors, value.credit, `${field}.credit`),
    sourceUrl: str(errors, value.sourceUrl, `${field}.sourceUrl`),
    width: num(errors, value.width, `${field}.width`),
    height: num(errors, value.height, `${field}.height`),
    fit: optEnum(errors, value.fit, `${field}.fit`, ["contain", "cover"]),
    position: optStr(errors, value.position, `${field}.position`),
  };
}

function validateImageBlock(errors: Errors, value: unknown, field: string, required: boolean): GuideSection["image"] {
  if (value === undefined || value === null) {
    if (required) errors.add("is required", field);
    return undefined;
  }
  if (!isRecord(value)) {
    errors.add("must be an object", field);
    return undefined;
  }
  const width = num(errors, value.width, `${field}.width`);
  const height = num(errors, value.height, `${field}.height`);
  if (required && (!width || !height)) errors.add("width and height are required for layout stability", field);
  return {
    src: str(errors, value.src, `${field}.src`, { required: true }),
    alt: str(errors, value.alt, `${field}.alt`, { required: true }),
    width: width ?? 0,
    height: height ?? 0,
    caption: str(errors, value.caption, `${field}.caption`),
  };
}

const SECTION_FLAGS = ["trailer", "starterPlanner", "downloadCalculator", "fruitTable", "tierList", "releaseFacts"] as const;

export function validateGuideSection(errors: Errors, value: unknown, field: string): GuideSection | undefined {
  if (!isRecord(value)) {
    errors.add("must be an object", field);
    return undefined;
  }
  const section: GuideSection = {
    id: str(errors, value.id, `${field}.id`, { slug: true }) || str(errors, value.title, `${field}.id (derived from title)`, { slug: true }),
    title: str(errors, value.title, `${field}.title`, { required: true }),
  };
  if (!section.id) return undefined;

  const paragraphs = strList(errors, value.paragraphs, `${field}.paragraphs`);
  if (paragraphs.length) section.paragraphs = paragraphs;
  const bullets = strList(errors, value.bullets, `${field}.bullets`);
  if (bullets.length) section.bullets = bullets;

  if (value.table !== undefined && value.table !== null) {
    if (!isRecord(value.table) || !Array.isArray(value.table.headers) || !Array.isArray(value.table.rows) || !value.table.rows.every((row: unknown) => Array.isArray(row) && row.every((cell: unknown) => typeof cell === "string"))) {
      errors.add("must be { headers: string[], rows: string[][] }", `${field}.table`);
    } else {
      section.table = { headers: value.table.headers as string[], rows: value.table.rows as string[][] };
    }
  }

  const sourceIds = strList(errors, value.sourceIds, `${field}.sourceIds`);
  if (sourceIds.length) section.sourceIds = sourceIds;

  for (const flag of SECTION_FLAGS) {
    if (value[flag] === true) section[flag] = true;
  }

  if (value.link !== undefined && value.link !== null) {
    if (!isRecord(value.link)) errors.add("must be { label, href }", `${field}.link`);
    else section.link = { label: str(errors, value.link.label, `${field}.link.label`, { required: true }), href: str(errors, value.link.href, `${field}.link.href`, { required: true }) };
  }

  if (value.image !== undefined && value.image !== null) {
    const image = validateImageBlock(errors, value.image, `${field}.image`, false);
    if (image) section.image = image;
  }

  if (value.puzzle !== undefined && value.puzzle !== null) {
    if (!isRecord(value.puzzle)) errors.add("must be { image, hint, furtherHint, solution }", `${field}.puzzle`);
    else {
      const image = validateImageBlock(errors, value.puzzle.image, `${field}.puzzle.image`, true);
      const solution = strList(errors, value.puzzle.solution, `${field}.puzzle.solution`);
      if (image && solution.length) {
        section.puzzle = { image, hint: str(errors, value.puzzle.hint, `${field}.puzzle.hint`), furtherHint: str(errors, value.puzzle.furtherHint, `${field}.puzzle.furtherHint`), solution };
      }
    }
  }

  return section;
}

export function validateGuideSections(errors: Errors, value: unknown, field: string): GuideSection[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.add("must be an array of sections", field);
    return [];
  }
  const sections: GuideSection[] = [];
  value.forEach((raw, index) => {
    const section = validateGuideSection(errors, raw, `${field}[${index}]`);
    if (section) {
      if (sections.some((existing) => existing.id === section.id)) errors.add(`duplicate section id "${section.id}"`, field);
      else sections.push(section);
    }
  });
  return sections;
}

export function validateGuideArticle(errors: Errors, raw: unknown): Record<string, unknown> {
  if (!isRecord(raw)) {
    errors.add("must be an object", "article");
    return {};
  }
  const value = raw;
  const title = str(errors, value.title, "title", { required: true, max: GUIDE_TITLE_MAX });
  const description = str(errors, value.description, "description", { required: true, max: GUIDE_DESCRIPTION_MAX });
  return {
    slug: str(errors, value.slug, "slug", { required: true, slug: true }),
    title,
    // Output keys are guide_articles columns; the form sends this one as
    // shortTitle, and the camelCase key used to reach PostgREST, which
    // rejected every article write with PGRST204 (no "shortTitle" column).
    short_title: str(errors, value.shortTitle, "shortTitle", { required: true, max: 60 }),
    description,
    cover: validateGuideCover(errors, value.cover, "cover") ?? null,
    category: str(errors, value.category, "category", { required: true }),
    status: enumValue(errors, value.status, "status", ["published", "preview", "draft"], "draft"),
    published_at: str(errors, value.publishedAt, "publishedAt", { date: true }),
    updated_at: str(errors, value.updatedAt, "updatedAt", { date: true }),
    sections: validateGuideSections(errors, value.sections, "sections"),
    related_slugs: strList(errors, value.relatedSlugs, "relatedSlugs"),
  };
}

export function validateGuideTopic(value: unknown): ValidateResult<Record<string, unknown>> {
  const errors = new Errors();
  if (!isRecord(value)) return { ok: false, errors: ["payload must be an object"] };

  const topic = {
    slug: str(errors, value.slug, "slug", { required: true, slug: true }),
    name: str(errors, value.name, "name", { required: true, max: 80 }),
    official_name: str(errors, value.officialName, "officialName", { max: 120 }),
    title: str(errors, value.title, "title", { required: true, max: GUIDE_TITLE_MAX }),
    description: str(errors, value.description, "description", { required: true, max: GUIDE_DESCRIPTION_MAX }),
    status: enumValue(errors, value.status, "status", ["published", "draft"], "draft"),
    kind: optEnum(errors, value.kind, "kind", ["collection", "wiki"]),
    hero_fact: optStr(errors, value.heroFact, "heroFact"),
    quick_answers: value.quickAnswers ?? [],
    platforms: strList(errors, value.platforms, "platforms"),
    release_date: str(errors, value.releaseDate, "releaseDate", { date: true }),
    release_kind: optEnum(errors, value.releaseKind, "releaseKind", ["demo"]),
    release_status: enumValue(errors, value.releaseStatus, "releaseStatus", ["upcoming", "released"], "upcoming"),
    publisher: str(errors, value.publisher, "publisher", { max: 120 }),
    cover: validateGuideCover(errors, value.cover, "cover"),
    trailer: null as unknown,
    published_at: str(errors, value.publishedAt, "publishedAt", { date: true }),
    updated_at: str(errors, value.updatedAt, "updatedAt", { date: true }),
    verified_at: str(errors, value.verifiedAt, "verifiedAt", { date: true }),
    sources: value.sources ?? [],
    sections: validateGuideSections(errors, value.sections, "sections"),
  };

  if (value.trailer !== undefined && value.trailer !== null) {
    if (!isRecord(value.trailer)) errors.add("must be { youtubeId, title, publishedAt }", "trailer");
    else {
      topic.trailer = {
        youtubeId: str(errors, value.trailer.youtubeId, "trailer.youtubeId", { required: true }),
        title: str(errors, value.trailer.title, "trailer.title", { required: true }),
        publishedAt: str(errors, value.trailer.publishedAt, "trailer.publishedAt", { date: true }),
      };
    }
  }
  if (!Array.isArray(value.quickAnswers) || !value.quickAnswers.every((qa: unknown) => isRecord(qa) && typeof qa.label === "string" && typeof qa.answer === "string" && typeof qa.href === "string")) {
    errors.add("must be an array of { label, answer, href }", "quickAnswers");
  } else {
    topic.quick_answers = value.quickAnswers;
  }
  if (!Array.isArray(value.sources) || !value.sources.every((source: unknown) => isRecord(source) && typeof source.id === "string" && typeof source.label === "string" && typeof source.url === "string")) {
    errors.add("must be an array of { id, label, url }", "sources");
  } else {
    topic.sources = value.sources;
  }
  if (!topic.cover) errors.add("is required", "cover");

  if (errors.list.length) return { ok: false, errors: errors.list };
  return { ok: true, value: topic };
}

export function validateGuideArticlePayload(value: unknown): ValidateResult<Record<string, unknown>> {
  const errors = new Errors();
  if (!isRecord(value)) return { ok: false, errors: ["payload must be an object"] };
  const article = validateGuideArticle(errors, value);
  if (errors.list.length) return { ok: false, errors: errors.list };
  return { ok: true, value: article };
}
