# SignalDesk

A live news desk for **Geopolitics & Markets** (US–Iran–Iraq, sanctions, banks, energy, shipping) and **AI & Tech**.
Every 15 minutes it pulls from X, Bluesky, publisher RSS feeds and Google News, merges duplicate coverage into one
story, and writes an editorial briefing (a Quick Brief and a cited Full Story) with links back to every original post and article.

**Live:** https://signaldesk-beryl-seven.vercel.app

- `/`: the introduction, a separate experience with no sidebar or dashboard: the SignalDesk mark and wordmark, the tagline, the Global Market Pulse ticker, and the seven desks as editorial cards. Choosing a desk enters the news application.
- Every other route is the news application (`src/app/(app)/layout.tsx`): compact header (logo back to the introduction, search, sync status, theme), the market ticker, a collapsible sidebar with every desk and tool, and a mobile drawer and tab bar.
- `/geopolitics`, `/markets`, `/economy`, `/technology`, `/business`, `/india`, `/science`: the seven desks, each with subcategories two levels deep (e.g. `/geopolitics/middle-east/iran`, `/economy/central-banks/rbi`). Old `?s=` links redirect here.
- `/top-stories` (ranked), `/latest` (chronological), `/trending`, `/today` (Today's Briefing), `/search`.
- `/countries`, `/countries/:slug`: Country Explorer. `/topics/:slug`: topic pages. `/following`: followed desks, countries and topics (kept in the browser only).
- `/browse`: every desk, subcategory and topic.
- `/markets/snapshot`: Market Snapshot (currencies, energy, metals, rates, crypto; licensed indices when configured) with source, timestamp, status, charts and related coverage. A market ticker runs above every news page.
- `/saved`, `/recent`, `/preferences`: saved stories, recently viewed and reading preferences, all kept in the browser (no account). "For you" on the home page uses only what the reader follows.
- `/brand`: logo, colour, type and component reference. `/privacy`: what the analytics records.
- `/story/:id`: a story's SignalDesk Brief (Quick Brief / Full Story) and every source, numbered.
- `/admin`: analytics and pipeline health (password protected).
- `/about`: how it works.

## Status (10 December 2026)

Production-ready and live. Last full check: 10 Dec 2026 on the live site, the local production build
(`next build` + `next start`) and the dev server (`next dev`).

**Verified working**
- **Pages:** 30 page types at phone, tablet and desktop widths (375, 768, 1440 px), in light and dark themes. No
  console errors, hydration warnings, broken images or horizontal overflow. A 220-page crawl of the live site returns
  200 everywhere except the expected redirects and a test 404; median response 234 ms, slowest 647 ms.
- **Reader features:** saved stories, recently viewed, following, reading preferences, theme (persists across
  reloads), search with desk, time-window and sort filters, the mobile menu (focus handling, Escape) and the
  collapsible sidebar.
- **Story pages:** the Quick Brief / Full Story switch. Every citation anchor resolves, and every source link is
  https and opens safely in a new tab.
- **News pipeline:** runs every 15 minutes (QStash). Every visible story has an AI summary, and about 44% carry a
  validated publisher photo; the rest show the desk illustration.
- **Market data:** 12 instruments shown. `npm run market:verify` checks every value and timestamp against the
  provider and passes 24/24.
- **Admin:** login, data-health dashboard and retry buttons. Unauthenticated calls to admin and ingest endpoints are
  refused.
- **Code health:** lint and type check clean; `npm test` passes 37/37.

**Needs credentials, a subscription or permission** (built where possible, switched off until then)
- **Indian and global indices:** Sensex, Nifty 50, Nifty Bank, India VIX, FTSE 100 and Nikkei 225 need a Twelve Data
  plan with display rights plus exchange approval. The adapter is built and off. S&P 500, Nasdaq and Dow need a
  separate licence. See [Market data](#market-data).
- **Indian gold and silver rates (IBJA):** need IBJA's written permission.
- **Gemini free tier:** the embedding quota and each model's daily generation quota run out on busy days (they reset
  at midnight Pacific time).
  - Without embeddings, runs are marked `partial`: word overlap plus an LLM check groups and merges stories instead.
  - Text generation walks a chain of models (see [LLM model chain](#llm-model-chain)): Gemini models with quota left,
    then Groq and OpenRouter free tiers when `GROQ_API_KEY` / `OPENROUTER_API_KEY` are set.
  - Billing on the Gemini project removes these limits; the site does not depend on it.
- **Stock photos (optional):** a free Unsplash key (`UNSPLASH_ACCESS_KEY`) adds labelled stock photos for stories with
  no usable publisher image. Pexels has paused new keys.

**Known limitations**
- Briefings are written from headlines and publisher descriptions, not full article text.
- Gold and silver show no daily change until a full previous day of prices has been recorded.
- An old link to a story that was merged into another redirects in the browser (meta refresh), not with an HTTP 308,
  because story pages stream.
- When every model in the chain is rate-limited or overloaded, new stories wait (they are not shown until triaged and
  summarised) and are picked up by the next run that gets through. Groq and OpenRouter models write in a slightly
  different style from Gemini; the same citation and figure checks apply to all of them.

## Taxonomy

`src/lib/taxonomy.ts` is the single definition of the 7 desks and 79 subcategories (stable ids = URL paths,
parent links, descriptions, match rules); `npm run taxonomy` syncs it to the `taxonomy` table. Each story stays
one row in `clusters`; `story_categories` links it to one primary path (desk → subcategory → leaf) and any
secondary nodes, and `story_countries` to the countries it names. Classification (`src/lib/classify.ts`) is
deterministic and costs no LLM calls: it scores headline, summary, topic tags, the LLM category and extracted
countries, and runs every ingest cycle for new or re-summarised stories (`npm run taxonomy -- --all` to redo all).
Related Coverage (`src/lib/related.ts`) separates stories that share specific, rarity-weighted entities from
curated area-to-area "potential implications".

## Market data

`src/lib/market/service.ts` is the only code that talks to market-data providers (one adapter per provider). It
normalises each quote (value, previous value, open/high/low only where the source has them, the source's own
timestamp, retrieval time, venue open/closed when reported) into `market_quotes`, keeps daily history in
`market_series`, and records provider health (last attempt/success, latest error, rate limits, calls today,
exponential backoff) in `market_providers`. Status comes from the data's own timestamp, never from fetch time:

| Status | Meaning |
|---|---|
| `DELAYED` | recent but not streaming (crypto cached ≤5 min; spot metals updated by the provider several times a day) |
| `END OF DAY` | dated daily close or fixing |
| `MARKET CLOSED` | weekend, or the venue reports it closed; last price shown with its date |
| `STALE` | older than expected (realtime > 6 h, intraday > 24 h, daily > 4 business days); dated, not current |
| `SOURCE NOT CONFIGURED` | an adapter exists but its licence/credentials are not set (admin only) |
| `API ERROR` | configured provider returned no value (error, rate limit, plan limit) (admin only) |
| `DATA UNAVAILABLE` | no source we may display (admin only) |

Instruments without a value (the last three statuses) are left out of every public surface: the ticker, the Market
Snapshot, the market panels on story and section pages, and `GET /api/market`. They stay defined, and they appear
automatically once a licensed source returns data. The admin page lists all of them with their status for diagnostics.

Nothing is labelled `LIVE`: no source is a licensed real-time feed. Each provider refreshes on its own interval
(ingest step 10, or in the background via `after()` when a read finds it stale; reads are memoised for 60 s).
Transient failures retry once, then back off (5, 10, 20 … min, max 6 h); the last good value is kept with its
original timestamp. Pages, the ticker and `GET /api/market` read only from the database, so the ticker and the
Market Snapshot always show the same figures, and the browser never calls a provider or sees a key.

| Instruments | Provider | Licence / terms | Freshness |
|---|---|---|---|
| USD/INR, EUR/USD, GBP/USD, USD/JPY | ECB euro reference rates via [Frankfurter](https://frankfurter.dev) (no key) | ECB statistics reusable with attribution | daily fixing ~16:00 CET |
| Brent, WTI, Henry Hub gas | U.S. EIA spot prices via FRED CSV (no key) | marked "Public Domain: Citation Requested" on FRED | daily, 1–3 business-day lag |
| US 10-year Treasury yield | Federal Reserve H.15 via FRED | public domain | daily, ~1 day lag |
| Bitcoin, Ether | Coinbase Exchange public market-data API (no key) | public endpoint, attributed | last trade, cached ≤5 min |
| Gold, silver (international spot, US$/troy oz) | [gold-api.com](https://gold-api.com) (no key) | terms §9: "Commercial use of the API is always permitted"; upstream source undisclosed, no warranty | provider updates several times a day; change is vs the last price recorded on the previous day |
| Sensex, Nifty 50, Nifty Bank, India VIX, FTSE 100, Nikkei 225 | Twelve Data (`BSESN`, `NSEI`, `NSEBANK`, `INDIAVIX`, `FTSE`, `N225`) — **adapter built, off** | needs a business plan with external display (Venture, from $149/mo) **and** each exchange's display approval | per plan; cached 15 min |

**Not available:**
- S&P 500, Nasdaq Composite, Dow: Twelve Data does not list them. FRED's copies are reprinted with the owners'
  permission, and FRED says it cannot grant reuse rights.
- IBJA gold and silver (₹/10 g, ₹/kg): only through IBJA's paid Rates API, and its terms forbid publishing them on a
  website without written permission.

International spot is never converted into rupees, because it is a different benchmark from the Indian rate (no
import duty or GST). No exchange or association site is scraped. Indian exchange licensing for reference:
- NSE website snapshot index feed: ₹4.6 lakh/yr.
- BSE 15-minute-delayed index data for a website: ₹50,000/yr, plus a redistribution licence.
- Contacts: marketdata@nse.co.in, indices@nse.co.in, datafeed.sales@bseindia.com.

To enable Twelve Data, set `TWELVE_DATA_API_KEY` and `TWELVE_DATA_DISPLAY_LICENSED=true` (the second is your
confirmation that the display licences are in place; a key alone does nothing).

- `npm run market -- --force`: refreshes everything and prints what was stored.
- `npm run market:verify`: re-fetches every priced instrument straight from its provider and checks the value,
  previous value, timestamp, change and status. It also tests the Twelve Data parser against a real response
  using Twelve Data's public demo key (EUR/USD only, not stored).

Instrument-to-news links (`src/lib/market/related.ts`):
- A story filed under the instrument's own section qualifies with one matching term.
- A story from another desk needs two distinct terms, for example a Hormuz tanker story for Brent, or RBI/FPI flows
  for USD/INR.
- Links are worded as context, not cause.

## Images

`src/lib/images/` resolves one validated photo per story, in ingest step 9b and by `npm run images` (backfill).
It never runs on a page view.

1. **Candidates**, in priority order:
   1. Feed media: media:content, then media:thumbnail, then enclosure, then an inline `<img>`.
   2. Up to three article pages: og:image, then twitter:image, then JSON-LD, then `image_src`. This includes
      articles linked from Bluesky and X posts.
   3. Newsroom Bluesky link cards (full-size rendition).
   4. X photos.

   Article pages are read only when robots.txt allows it. Al Jazeera's feed links, for example, are disallowed.
2. **Validation**:
   - HTTP status, plus the real format and pixel size read from the file header (`probe.ts`).
   - Must be at least 400×210 and not banner-shaped.
   - Rejects logos, adverts, tracking pixels and site-default share images (the same URL on 3+ stories).
3. **Storage**: the chosen URL, original URL, source, credit, alt, size, format, status
   (`valid`/`missing`/`rejected`/`failed`/`recheck`) and timestamps go on `clusters`.
   - Transient failures retry after 15, 30, 60 … minutes, up to 5 attempts.
   - Stories with no image are looked at again only when new reports arrive.
   - Each run is logged in `image_runs`.
4. **Delivery** (`CoverImage` + `cdn.ts`):
   - `next/image` with a per-image loader that requests sized WebP renditions from the publisher's own CDN
     (BBC, CNBC, Al Jazeera, The Verge, MIT TR, Wired, X, Bluesky, Unsplash, Pexels).
   - Other hosts are served `unoptimized` from the original URL.
   - Publisher photos are never copied into Vercel's image cache: they aren't ours, and the Hobby plan allows only
     5K transformations a month.
   - Space is reserved for each image, the lead image preloads and the rest lazy-load. A skeleton shows until the
     image loads.
   - If a browser fails to load an image, it reports this to `/api/images/report`, which queues a server re-check.
5. **Fallbacks**, in order:
   1. A licensed Pexels/Unsplash photo, labelled "Illustrative", if a key is set. Pexels has paused new keys.
   2. SignalDesk's own desk artwork (`CategoryArt`), varied per story.

   Conflict and security stories never get stock photos.

`/admin` shows image and market-data health, with retry buttons.

## Architecture

```
QStash (*/15) ─┐                         ┌─> Neon Postgres: items, clusters, ingest_runs, events
GH Actions ────┼─> /api/ingest ──────────┤
Admin button ──┘   1. fetch: RSS + Google News + Bluesky + X (TwitterAPI.io)
                   2. drop stale and already-seen (canonical URL / tweet id)
                   3. embed (gemini-embedding-001, 768-d)
                   4. cluster: cosine >= 0.93 merge; 0.87–0.93 LLM confirms "same event?"
                      (no embedding quota left: word-overlap shortlist + LLM decides)
                   5. consolidate stories that split across runs (close embeddings, or
                      shared headline words when a story has none; the LLM confirms each merge)
                   6. LLM triage: off-topic clusters dropped, desk assigned
                   7. LLM synthesis: headline, 2-sentence summary, bullets, impact, category
                   8. editorial briefings: Quick Brief + Full Story per story (below)
                   9. taxonomy classification (no LLM)
                  9b. story images: extract, validate, store (≤40 stories, ≤45 s)
                  10. market data refresh (ECB, FRED, Coinbase, gold-api; each on its own interval)
Browser ──> /api/track (sendBeacon) ──> events ──> /admin
```

- **One Next.js app** (App Router) on Vercel: the site, the admin page and the API routes.
- **Lease lock** in Postgres, so overlapping triggers never run the pipeline twice.
- **Analytics are first-party**: a random visitor ID in localStorage, a session ID that rotates after 30 minutes
  idle, and dwell time counted only while the tab is visible (Page Visibility API). Events are sent with
  `navigator.sendBeacon` on `visibilitychange` and `pagehide`, plus a 15-second heartbeat.
- **Personalisation is local**: saved stories (`sd_saved`), recently viewed (`sd_recent`), preferences
  (`sd_prefs`), follows (`sd_follow`) and theme live in localStorage. The follow list is sent with the request
  for `/api/following` and not stored. `/preferences` resets them or clears all SignalDesk data from the browser.

## Security and deployment

- **Region:** `vercel.json` runs the functions in `sin1` (Singapore), next to the Neon database
  (`ap-southeast-1`). Running them in the default US region added about a second to every page.
- **Secrets:** only server-side environment variables (see `.env.example`); none are `NEXT_PUBLIC_`, none are in the
  repository, and the browser never calls a provider directly. Provider errors are logged with keys redacted.
- **Ingest** (`/api/ingest`) accepts only a valid QStash signature, `Authorization: Bearer $CRON_SECRET`, or an admin
  session.
- **Admin:**
  - Sessions are an HMAC-signed, httpOnly, SameSite cookie with a 7-day expiry, compared in constant time.
  - Sign-in is refused for 15 minutes after 8 failed attempts from one IP (`admin_login_failures`).
- **Headers on every response:** `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `X-Frame-Options: DENY`, and a
  CSP limited to `frame-ancestors`, `base-uri`, `form-action` and `object-src`. A full script/image CSP isn't set,
  because photos are hotlinked from many publisher CDNs and the theme script runs inline before paint.
- **Untrusted input:**
  - Feed items need an http(s) link.
  - Image and page fetches refuse private, loopback and internal addresses.
  - SQL is parameterised throughout.
  - Public endpoints (`/api/track`, `/api/following`, `/api/images/report`) validate and cap their input.

## LLM model chain

Every structured-JSON call (triage, summaries, grouping checks, topics, briefings) goes through `generateJson` in
`src/lib/gemini.ts`, which tries models in order until one returns valid JSON with the required fields:

1. The requested Gemini model, then `GEMINI_FALLBACK_MODEL`, then `GEMINI_EXTRA_MODELS`. Each Gemini model has its own
   free daily quota.
2. `GROQ_MODELS` on Groq, if `GROQ_API_KEY` is set.
3. `OPENROUTER_MODELS` on OpenRouter, if `OPENROUTER_API_KEY` is set.

A model that hits a limit is skipped:
- until midnight Pacific time for a Gemini daily quota;
- for 60 s for a per-minute limit;
- for 3 minutes when overloaded.

So later calls in a run don't wait on it. Each call records which model answered (`_model`), and briefings store it
with the version. `npm run llm:check` sends one tiny request to every model in the chain and lists the models each
configured provider offers. It never prints keys.

## Editorial briefings

Each story gets a **Quick Brief** (about 100–150 words) and a **Full Story** (sections such as background,
how it developed, where things stand, key players, why it matters, global impact, what happens next,
what's unclear and takeaways). Code in `src/lib/briefing/`.

1. **Source dossier** (`dossier.ts`, no LLM): reports are ordered chronologically and grouped so that syndicated
   copies and an outlet's web/X/Bluesky versions of the same report become one numbered entry ("also carried by")
   and are never counted as independent confirmation. Large stories are sampled: the first reports, the latest,
   and the most informative of the rest.
2. **Generation** (`generate.ts`): one structured-JSON call per story (`gemini-3.5-flash`, falling back to
   flash-lite). Every factual sentence must cite dossier entries as `[n]`. Background that does not come from the
   reports is allowed only in sections marked as context, which the page labels. Length follows the evidence:
   a story with two short reports gets a short Full Story, not a padded one.
3. **Validation** (`validate.ts`): citations to entries the model wasn't shown are removed; quotation marks around
   wording that is not verbatim in the sources are removed; sentences with money, percentage or quantity figures
   that do not appear in the sources are dropped. Malformed output is retried once.
4. **Updates**: a story is re-briefed only when coverage grows meaningfully (at least 2 more reports and 20% more,
   at least 30 minutes after the last version). The previous version is passed in so established facts are kept,
   reports new since then are marked, and the page shows "New in this update". Every version is stored in
   `briefing_revisions`.

Limits: SignalDesk works from headlines and publisher descriptions, not full article text (Google News items have
headlines only). Stories resting on one short report get no Full Story until more reporting arrives.
`npm run briefings` backfills or regenerates (`--ids=`, `--as-of=`); `npm test` runs the dossier and validator tests.

## Running locally

```bash
cp .env.example .env.local   # fill in the keys
npm install
npm run db:migrate           # create tables in Neon
npm run ingest               # run one ingestion cycle from the CLI
npm run dev
```

Checks before deploying:

```bash
npm run lint && npx tsc --noEmit
npm test                     # unit tests (briefings, taxonomy, images, market)
npm run build                # production build
npm run market:verify        # live market values against their providers
```

Pushing to `main` deploys to Vercel. Set the same environment variables there as in `.env.local`. The 15-minute
ingest schedule is a QStash schedule pointing at `/api/ingest`.

Sources live in `src/lib/config.ts`. The pipeline is in `src/lib/ingest/pipeline.ts`.
