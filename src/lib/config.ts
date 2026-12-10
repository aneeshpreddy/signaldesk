// Editorial configuration: desks, categories and curated sources.
// Every feed below was checked live on 2026-12-10 (VentureBeat 429, Guardian 403
// and Iran International's empty feed were dropped).

export type Desk = "tech" | "geo";

export const DESKS: Record<Desk, { label: string; short: string; blurb: string; categories: string[] }> = {
  geo: {
    label: "Geopolitics & Markets",
    short: "Geopolitics",
    blurb: "US–Iran–Iraq, sanctions, banks, energy and the global markets they move.",
    categories: [
      "US–Iran–Iraq",
      "Sanctions & Banks",
      "Energy & Shipping",
      "Markets & Economy",
      "Conflict & Security",
      "Diplomacy",
    ],
  },
  tech: {
    label: "AI & Tech",
    short: "AI & Tech",
    blurb: "Model releases, AI labs, chips, funding and tech policy.",
    categories: [
      "Models & Research",
      "Products & Launches",
      "Funding & Deals",
      "Chips & Infrastructure",
      "Policy & Regulation",
    ],
  },
};

export const ALL_CATEGORIES = [...DESKS.geo.categories, ...DESKS.tech.categories, "Other"];

export interface FeedSource {
  name: string;
  url: string;
  desk: Desk;
  connector: "rss" | "gnews";
}

const gnews = (q: string) =>
  `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-US&gl=US&ceid=US:en`;

export const FEEDS: FeedSource[] = [
  // --- Geopolitics & Markets ---
  { name: "Al Jazeera", url: "https://www.aljazeera.com/xml/rss/all.xml", desk: "geo", connector: "rss" },
  { name: "BBC Middle East", url: "https://feeds.bbci.co.uk/news/world/middle_east/rss.xml", desk: "geo", connector: "rss" },
  { name: "BBC Business", url: "https://feeds.bbci.co.uk/news/business/rss.xml", desk: "geo", connector: "rss" },
  { name: "Al-Monitor", url: "https://www.al-monitor.com/rss", desk: "geo", connector: "rss" },
  { name: "CNBC World", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=100727362", desk: "geo", connector: "rss" },
  { name: "CNBC Energy", url: "https://search.cnbc.com/rs/search/combinedcms/view.xml?partnerId=wrss01&id=19836768", desk: "geo", connector: "rss" },
  { name: "OilPrice", url: "https://oilprice.com/rss/main", desk: "geo", connector: "rss" },
  { name: "NPR World", url: "https://feeds.npr.org/1004/rss.xml", desk: "geo", connector: "rss" },
  { name: "Federal Reserve", url: "https://www.federalreserve.gov/feeds/press_all.xml", desk: "geo", connector: "rss" },
  { name: "Google News", url: gnews("Iran (sanctions OR Iraq OR Hormuz OR Treasury) when:1d"), desk: "geo", connector: "gnews" },
  { name: "Google News", url: gnews("(OFAC OR Treasury) sanctions bank when:2d"), desk: "geo", connector: "gnews" },
  { name: "Google News", url: gnews("oil prices (Brent OR OPEC OR tanker) when:1d"), desk: "geo", connector: "gnews" },

  // --- AI & Tech ---
  { name: "TechCrunch", url: "https://techcrunch.com/feed/", desk: "tech", connector: "rss" },
  { name: "The Verge", url: "https://www.theverge.com/rss/index.xml", desk: "tech", connector: "rss" },
  { name: "Ars Technica", url: "https://feeds.arstechnica.com/arstechnica/index", desk: "tech", connector: "rss" },
  { name: "Wired", url: "https://www.wired.com/feed/tag/ai/latest/rss", desk: "tech", connector: "rss" },
  { name: "MIT Technology Review", url: "https://www.technologyreview.com/feed/", desk: "tech", connector: "rss" },
  { name: "Hacker News", url: "https://hnrss.org/frontpage?points=150", desk: "tech", connector: "rss" },
  { name: "OpenAI", url: "https://openai.com/news/rss.xml", desk: "tech", connector: "rss" },
  { name: "Google AI Blog", url: "https://blog.google/technology/ai/rss/", desk: "tech", connector: "rss" },
  { name: "Google News", url: gnews("(OpenAI OR Anthropic OR \"Google DeepMind\" OR Nvidia OR \"AI model\") when:1d"), desk: "tech", connector: "gnews" },
];

// X accounts polled through TwitterAPI.io (one grouped search per desk per cycle).
export const X_HANDLES: Record<Desk, string[]> = {
  geo: [
    "Reuters", "AP", "BBCBreaking", "AJEnglish", "USTreasury", "StateDept",
    "CENTCOM", "business", "FT", "JavierBlas",
  ],
  tech: [
    "OpenAI", "AnthropicAI", "GoogleDeepMind", "AIatMeta", "MistralAI",
    "huggingface", "nvidia", "sama", "karpathy", "TechCrunch",
  ],
};

// Bluesky accounts read via the public AppView (no key needed). Checked live.
export const BLUESKY_HANDLES: { handle: string; name: string; desk: Desk }[] = [
  { handle: "reuters.com", name: "Reuters", desk: "geo" },
  { handle: "apnews.com", name: "AP", desk: "geo" },
  { handle: "aljazeera.com", name: "Al Jazeera", desk: "geo" },
  { handle: "wsj.com", name: "WSJ", desk: "geo" },
  { handle: "bloomberg.com", name: "Bloomberg", desk: "geo" },
  { handle: "techcrunch.com", name: "TechCrunch", desk: "tech" },
  { handle: "arstechnica.com", name: "Ars Technica", desk: "tech" },
  { handle: "theverge.com", name: "The Verge", desk: "tech" },
];

// Pipeline tuning.
export const PIPELINE = {
  maxItemAgeHours: 36,          // ignore anything older than this
  clusterWindowHours: 36,       // only merge into clusters active within this window
  // Tuned 2026-12-10 on 180 real items (gemini-embedding-001, 768d): same-event pairs
  // sit at >= 0.92, while unrelated news still scores 0.80-0.88 in this space.
  mergeAuto: 0.93,              // cosine >= this: merge without asking the LLM
  mergeAsk: 0.87,               // cosine in [ask, auto): ask the LLM to confirm
  maxSummariesPerRun: 48,
  maxBriefingsPerRun: 5,          // long-form Quick Brief + Full Story generations per run (one LLM call each)
  maxBriefingsPerDay: 250,        // keeps briefings from eating the text-model quota that summaries/triage need
  clustersPerLlmCall: 8,
  embedDim: 768,
  // Gemini free tier: 100 embed requests/min, and every text in a batch counts as one.
  // Each run embeds at most maxEmbedPerRun unclustered items (newest first); the rest
  // stay queued for the next run.
  // Measured: a second batch 61-65 s after the first still hit the minute quota, so each run
  // embeds ONE batch. ~30 new items arrive per 15-min run, so 80/run still drains any backlog.
  embedBatch: 80,
  maxEmbedPerRun: 80,
  // Story consolidation: centroid pairs at or above this are sent to the LLM as "same event?".
  // Measured on 296 live stories: true duplicates sat at 0.93-0.98; 0.92 gives ~130 candidates.
  consolidateMin: 0.92,
};
