-- Guides move from compiled-in TypeScript content files
-- (src/lib/guides/*.ts, static SSG, edits require a deploy) into Supabase
-- tables edited through the admin panel, mirroring how games already work:
-- ISR rendering + admin API writes that revalidate caches.
--
-- Field names map 1:1 to the GuideTopic / GuideArticle interfaces in
-- src/lib/guides/types.ts; JSONB holds the structured shapes (cover,
-- sections, quick_answers, sources, ...) so the existing render components
-- keep working unchanged. Content dates stay TEXT and are copied verbatim
-- from the TS files by scripts/migrate-guides-to-db.mjs — the sitemap's
-- <lastmod> values derive from them and must not drift. created_at is the
-- only row-level timestamp (no auto-bumped updated_at: SEO dates are
-- editorial, not mechanical).
--
-- RLS mirrors games: anonymous roles may only SELECT published rows (the
-- public site reads through the service-role client anyway; this is defence
-- in depth for anyone querying with the anon key).

create table guide_topics (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  official_name text not null default '',
  title text not null,
  description text not null,
  status text not null default 'draft' check (status in ('published', 'draft')),
  kind text check (kind in ('collection', 'wiki')),
  hero_fact text,
  quick_answers jsonb not null default '[]'::jsonb,
  platforms jsonb not null default '[]'::jsonb,
  release_date text not null default '',
  release_kind text,
  release_status text not null default 'upcoming' check (release_status in ('upcoming', 'released')),
  publisher text not null default '',
  cover jsonb not null,
  trailer jsonb,
  published_at text not null default '',
  updated_at text not null default '',
  verified_at text not null default '',
  sources jsonb not null default '[]'::jsonb,
  sections jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table guide_articles (
  id uuid primary key default gen_random_uuid(),
  topic_id uuid not null references guide_topics(id) on delete cascade,
  slug text not null,
  title text not null,
  short_title text not null,
  description text not null,
  cover jsonb,
  category text not null default '',
  status text not null default 'draft' check (status in ('published', 'preview', 'draft')),
  published_at text not null default '',
  updated_at text not null default '',
  sections jsonb not null default '[]'::jsonb,
  related_slugs jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (topic_id, slug)
);

create index guide_articles_topic_id_idx on guide_articles (topic_id);

alter table guide_topics enable row level security;
alter table guide_articles enable row level security;

create policy "anon reads published guide topics"
  on guide_topics for select to anon using (status = 'published');

create policy "anon reads articles of published topics"
  on guide_articles for select to anon
  using (exists (select 1 from guide_topics t where t.id = topic_id and t.status = 'published'));
