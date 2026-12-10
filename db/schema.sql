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
