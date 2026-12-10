-- SignalDesk schema. Idempotent: safe to run repeatedly (npm run db:migrate).

-- A story = a cluster of raw items that cover the same real-world event.
create table if not exists clusters (
  id                 bigserial primary key,
  desk               text not null,                 -- 'tech' | 'geo'
  headline           text,
  summary            text,
  bullets            jsonb not null default '[]',
  impact             text,                          -- "why it matters" / financial impact line
  category           text,
  importance         int  not null default 2,       -- 1..5, set by the LLM
  relevant           boolean not null default true, -- LLM marks off-topic clusters false
  triaged            boolean not null default false, -- relevance check done
  centroid           real[],
  item_count         int  not null default 0,
  source_count       int  not null default 0,       -- distinct outlets / handles
  x_count            int  not null default 0,
  origin             text,                          -- 'x' | 'press' | 'bluesky'
  first_published_at timestamptz,
  last_item_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  needs_summary      boolean not null default true,
  summarized_at      timestamptz
);
create index if not exists clusters_last_item_idx on clusters (last_item_at desc);
create index if not exists clusters_needs_summary_idx on clusters (needs_summary) where needs_summary;

-- Raw items exactly as fetched from each source.
create table if not exists items (
  id           bigserial primary key,
  uid          text not null unique,                -- canonical URL or 'x:<tweet id>'
  kind         text not null,                       -- 'press' | 'x' | 'bluesky'
  connector    text not null,                       -- 'rss' | 'gnews' | 'x' | 'bluesky'
  source_name  text not null,                       -- outlet name or @handle
  url          text not null,
  title        text not null,
  snippet      text,
  published_at timestamptz,
  fetched_at   timestamptz not null default now(),
  desk         text not null,
  cluster_id   bigint references clusters(id) on delete set null,
  embedding    real[],
  run_id       bigint
);
create index if not exists items_cluster_idx on items (cluster_id);
create index if not exists items_fetched_idx on items (fetched_at desc);

-- One row per ingestion cycle, for the operator dashboard.
create table if not exists ingest_runs (
  id            bigserial primary key,
  trigger       text not null,                      -- 'qstash' | 'cron' | 'manual' | 'local'
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  status        text not null default 'running',    -- running | ok | partial | error | skipped
  fetched       int not null default 0,
  new_items     int not null default 0,
  new_clusters  int not null default 0,
  merged        int not null default 0,
  llm_calls     int not null default 0,
  summarized    int not null default 0,
  duration_ms   int,
  connectors    jsonb not null default '{}',
  errors        jsonb not null default '[]'
);
create index if not exists ingest_runs_started_idx on ingest_runs (started_at desc);

-- Lease-style lock so overlapping triggers (QStash + GitHub Actions + manual) never double-run.
create table if not exists ingest_lock (
  id           int primary key,
  locked_until timestamptz not null default 'epoch',
  holder       text
);
insert into ingest_lock (id) values (1) on conflict do nothing;

-- Key/value state (e.g. last successful X poll time).
create table if not exists kv (
  key   text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);

-- First-party analytics events.
create table if not exists events (
  id          bigserial primary key,
  ts          timestamptz not null default now(),
  visitor_id  text not null,
  session_id  text not null,
  type        text not null,   -- pageview | dwell | open_story | expand_sources | outbound | search | filter | scroll
  path        text,
  story_id    bigint,
  target_url  text,
  target_kind text,            -- 'x' | 'press' | 'bluesky'
  value_ms    int,
  scroll_pct  int,
  query       text,
  referrer    text,
  device      text,
  country     text,
  is_new      boolean,
  meta        jsonb
);
create index if not exists events_ts_idx on events (ts desc);
create index if not exists events_type_ts_idx on events (type, ts desc);
create index if not exists events_session_idx on events (session_id);

-- Per-item embedding (unit-normalised), kept so stories can be re-clustered or
-- matched member-by-member without spending embedding quota again.
alter table items add column if not exists embedding real[];

-- Redesign (2026-12-10): cover images and topic tags. Additive only.
-- Publisher image carried by the feed / Bluesky link card / X media / og:image.
alter table items add column if not exists image_url text;
-- Topic tags (1-3 named entities or themes) written by the summarizer; drive trending + topic pages.
alter table clusters add column if not exists topics jsonb not null default '[]';
alter table clusters add column if not exists topics_tagged boolean not null default false;
-- Optional stock image (Pexels) for stories without a publisher image. Always illustrative.
alter table clusters add column if not exists image_url text;
alter table clusters add column if not exists image_source text;        -- 'pexels'
alter table clusters add column if not exists image_credit text;        -- photographer name
alter table clusters add column if not exists image_credit_url text;    -- photographer / photo page
alter table clusters add column if not exists image_illustrative boolean not null default false;
alter table clusters add column if not exists og_checked boolean not null default false; -- og:image lookup attempted
create index if not exists clusters_topics_idx on clusters using gin (topics);

-- Story consolidation: a cluster absorbed into another keeps its row (old /story/<id> links redirect).
alter table clusters add column if not exists merged_into bigint;
-- Pairs already judged by the LLM, so a run never re-asks the same question.
create table if not exists cluster_pair_checks (
  a bigint not null,
  b bigint not null,
  same boolean not null,
  checked_at timestamptz not null default now(),
  primary key (a, b)
);

-- Editorial briefings (Quick Brief + Full Story), generated per story from its numbered source dossier.
-- `briefing` holds the current version; every version is also kept in briefing_revisions.
alter table clusters add column if not exists briefing jsonb;
alter table clusters add column if not exists briefing_version int not null default 0;
alter table clusters add column if not exists briefing_at timestamptz;
alter table clusters add column if not exists briefing_item_count int not null default 0; -- item_count the last attempt saw
alter table clusters add column if not exists briefing_attempts int not null default 0;   -- consecutive failures
alter table clusters add column if not exists briefing_error text;
create table if not exists briefing_revisions (
  id          bigserial primary key,
  cluster_id  bigint not null references clusters(id) on delete cascade,
  version     int not null,
  created_at  timestamptz not null default now(),
  item_count  int not null,
  model       text,
  reason      text,                                 -- 'initial' | 'update'
  briefing    jsonb not null
);
create index if not exists briefing_revisions_cluster_idx on briefing_revisions (cluster_id, version desc);

-- Phase 2 (2026-12-10): news taxonomy. Nodes are defined in src/lib/taxonomy.ts and synced here
-- (npm run taxonomy). A story keeps one row in clusters; categories and countries are links.
create table if not exists taxonomy (
  id          text primary key,                 -- URL path, e.g. 'geopolitics/middle-east/iran'
  parent_id   text references taxonomy(id),
  slug        text not null,
  label       text not null,
  short_label text,
  description text not null,
  depth       int  not null,
  position    int  not null
);
create table if not exists story_categories (
  cluster_id bigint not null references clusters(id) on delete cascade,
  node_id    text   not null references taxonomy(id),
  is_primary boolean not null default false,     -- on the story's primary path (desk → … → leaf)
  score      real   not null,
  primary key (cluster_id, node_id)
);
create index if not exists story_categories_node_idx on story_categories (node_id, cluster_id);
create table if not exists story_countries (
  cluster_id bigint not null references clusters(id) on delete cascade,
  country    text   not null,                    -- ISO 3166-1 alpha-2 (src/lib/countries.ts)
  score      real   not null,                    -- 3+ = named in headline or tags; 1-2 = mentioned in text
  primary key (cluster_id, country)
);
create index if not exists story_countries_country_idx on story_countries (country, score desc);
alter table clusters add column if not exists primary_node text;   -- deepest node of the primary path
alter table clusters add column if not exists classified_at timestamptz;
alter table clusters add column if not exists taxonomy_version int;
create index if not exists clusters_primary_node_idx on clusters (primary_node);

-- ---------- Market data (Phase 3) ----------
-- Latest normalised quote per instrument. Written only by src/lib/market/service.ts from verified,
-- redistributable sources; instruments without such a source never get a row (shown as unavailable).
create table if not exists market_quotes (
  instrument   text primary key,
  value        double precision not null,
  prev_close   double precision,          -- previous observation (end-of-day series) or 24h open (crypto)
  open         double precision,
  high         double precision,
  low          double precision,
  as_of        timestamptz not null,      -- time the value refers to (trade time, or fixing date)
  provider     text not null,
  fetched_at   timestamptz not null default now(),
  error        text                       -- last refresh error, if the stored value is being kept
);

-- Daily history used for charts. Only real observations; gaps are left as gaps.
create table if not exists market_series (
  instrument text not null,
  d          date not null,
  value      double precision not null,
  primary key (instrument, d)
);

-- ---------- Image pipeline (2026-12-10) ----------
-- Where an item's image came from in the feed ('media:content', 'media:thumbnail', 'enclosure',
-- 'content-img', 'bluesky-card', 'x-photo') and the article a social post links to (for og:image).
alter table items add column if not exists image_kind text;
alter table items add column if not exists link_url text;
-- The story's chosen, validated image. image_url / image_source / image_credit / image_credit_url /
-- image_illustrative already exist above and are reused: image_source is now the extraction path
-- ('rss', 'og', 'twitter', 'jsonld', 'bluesky', 'x', 'pexels', 'unsplash').
alter table clusters add column if not exists original_image_url text;   -- URL exactly as found, before cleanup
alter table clusters add column if not exists image_alt text;            -- publisher alt text (og:image:alt etc.)
alter table clusters add column if not exists image_width int;           -- measured from the file header
alter table clusters add column if not exists image_height int;
alter table clusters add column if not exists image_format text;         -- jpeg | png | webp | avif
-- valid | missing (no metadata anywhere) | rejected (only logos/too small/generic) | failed (network; retried) | recheck
alter table clusters add column if not exists image_status text;
alter table clusters add column if not exists image_validated_at timestamptz;
alter table clusters add column if not exists image_fetched_at timestamptz;   -- last resolution attempt
alter table clusters add column if not exists image_attempts int not null default 0;
alter table clusters add column if not exists image_next_try timestamptz;
alter table clusters add column if not exists image_error text;
alter table clusters add column if not exists image_reports int not null default 0; -- browser load failures reported
create index if not exists clusters_image_status_idx on clusters (image_status, image_next_try);
create table if not exists image_runs (
  id          bigserial primary key,
  started_at  timestamptz not null default now(),
  finished_at timestamptz,
  trigger     text not null,               -- 'ingest' | 'backfill' | 'admin'
  processed   int not null default 0,
  valid       int not null default 0,
  missing     int not null default 0,
  rejected    int not null default 0,
  failed      int not null default 0,
  stock       int not null default 0,
  requests    int not null default 0,      -- outbound HTTP requests made
  errors      jsonb not null default '[]'
);
-- Licensed fallback photos per desk (Pexels / Unsplash), refreshed rarely; hotlinked, never rehosted.
create table if not exists fallback_images (
  provider    text not null,
  photo_id    text not null,
  desk        text not null,
  url         text not null,
  width       int,
  height      int,
  alt         text,
  credit      text not null,
  credit_url  text not null,
  download_location text,                  -- Unsplash download-tracking endpoint
  fetched_at  timestamptz not null default now(),
  primary key (provider, photo_id, desk)
);

-- ---------- Market provider health (2026-12-10) ----------
create table if not exists market_providers (
  provider             text primary key,
  last_attempt_at      timestamptz,
  last_success_at      timestamptz,
  last_status          text,               -- 'ok' | 'error' | 'rate_limited' | 'auth' | 'not_configured'
  last_error           text,
  last_ms              int,
  consecutive_failures int not null default 0,
  next_try_at          timestamptz,        -- exponential backoff after failures
  rate_limited         int not null default 0,
  calls_day            date,
  calls_today          int not null default 0
);
-- Venue open/closed flag as reported by the provider (Twelve Data is_market_open); null when unknown.
alter table market_quotes add column if not exists market_open boolean;

-- Failed admin sign-ins, for rate limiting (rows older than a day are pruned on the next failure).
create table if not exists admin_login_failures (
  ip  text not null,
  at  timestamptz not null default now()
);
create index if not exists admin_login_failures_ip_at on admin_login_failures (ip, at);
