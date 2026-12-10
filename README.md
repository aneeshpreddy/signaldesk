# SignalDesk

A live news desk for **Geopolitics & Markets** (US–Iran–Iraq, sanctions, banks, energy, shipping) and **AI & Tech**.
Every 15 minutes it pulls from X, Bluesky, publisher RSS feeds and Google News, merges duplicate coverage into one
story, and writes a short neutral brief with links back to every original post and article.

**Live:** https://signaldesk-beryl-seven.vercel.app

- `/`: the public site. No sign-in.
- `/story/:id`: a story with its timeline and every source.
- `/admin`: analytics and pipeline health (password protected).
- `/about`: how it works.

## Architecture

```
QStash (*/15) ─┐                         ┌─> Neon Postgres: items, clusters, ingest_runs, events
GH Actions ────┼─> /api/ingest ──────────┤
Admin button ──┘   1. fetch: RSS + Google News + Bluesky + X (TwitterAPI.io)
                   2. drop stale and already-seen (canonical URL / tweet id)
                   3. embed (gemini-embedding-001, 768-d)
                   4. cluster: cosine >= 0.93 merge; 0.87–0.93 LLM confirms "same event?"
                   5. LLM triage: off-topic clusters dropped, desk assigned
                   6. LLM synthesis: headline, 2-sentence brief, bullets, impact line, category
Browser ──> /api/track (sendBeacon) ──> events ──> /admin
```

- **One Next.js app** (App Router) on Vercel: the site, the admin page and the API routes.
- **Lease lock** in Postgres, so overlapping triggers never run the pipeline twice.
- **Analytics are first-party**: a random visitor ID in localStorage, a session ID that rotates after 30 minutes
  idle, and dwell time counted only while the tab is visible (Page Visibility API). Events are sent with
  `navigator.sendBeacon` on `visibilitychange` and `pagehide`, plus a 15-second heartbeat.

## Running locally

```bash
cp .env.example .env.local   # fill in the keys
npm install
npm run db:migrate           # create tables in Neon
npm run ingest               # run one ingestion cycle from the CLI
npm run dev
```

Sources live in `src/lib/config.ts`. The pipeline is in `src/lib/ingest/pipeline.ts`.
