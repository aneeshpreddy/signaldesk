import type { Desk } from "./config";

// Coverage areas. Each maps onto data the pipeline actually produces: the LLM-assigned
// category, the desk, topic tags, and words in the headline / summary / topics.
// A story belongs to an area if ANY of its rules matches; within a rule ALL parts must match.
// Nothing here is a hand-curated story list.
export interface Rule {
  desk?: Desk;
  categories?: string[];
  topic?: string;
  /** Whole-word matches (case-insensitive) against headline, summary and topic tags. */
  terms?: string[];
}

export interface SubLink {
  label: string;
  href: string;
}

export interface Section {
  slug: string;
  label: string;
  short?: string;
  blurb: string;
  rules: Rule[];
  /** Shown on coverage cards: a few real filters inside the area. */
  subs?: SubLink[];
  /** Only reachable by URL (kept for links shared before the coverage areas existed). */
  legacy?: boolean;
}

const MARKET_TERMS = [
  "stock", "stocks", "shares", "equities", "equity", "bond", "bonds", "yield", "yields", "treasury", "treasuries",
  "currency", "currencies", "dollar", "rupee", "yen", "euro", "sterling", "yuan", "gold", "futures", "wall street",
  "nasdaq", "s&p", "dow", "ftse", "nikkei", "sensex", "nifty", "investor", "investors", "markets", "market",
  "crypto", "bitcoin", "brent", "crude", "oil prices", "hedge fund", "valuation",
];
const ECON_TERMS = [
  "economy", "economic", "inflation", "gdp", "growth", "recession", "jobs", "unemployment", "payrolls", "wages",
  "central bank", "federal reserve", "fed", "interest rate", "interest rates", "rate hike", "rate cut", "ecb", "rbi",
  "bank of england", "bank of japan", "budget", "deficit", "debt", "tariff", "tariffs", "trade", "tax", "taxes",
  "shutdown", "spending", "fiscal", "monetary", "house prices", "housing", "consumer", "policy",
];
const BUSINESS_TERMS = [
  "earnings", "profit", "profits", "revenue", "merger", "acquisition", "acquire", "acquires", "takeover", "deal",
  "ipo", "ceo", "chief executive", "cfo", "layoffs", "job cuts", "startup", "chipmaker", "carmaker", "automaker",
  "retailer", "airline", "company", "companies", "firm", "board", "shareholders", "lawsuit", "antitrust",
];
const INDIA_TERMS = [
  "india", "indian", "new delhi", "delhi", "mumbai", "modi", "rupee", "sensex", "nifty", "rbi", "pakistan",
  "bangladesh", "sri lanka", "nepal", "bhutan", "maldives", "south asia",
];
const SCIENCE_TERMS = [
  "climate", "temperature", "temperatures", "emissions", "carbon", "renewable", "renewables", "solar", "wind power",
  "nuclear", "science", "scientist", "scientists", "space", "nasa", "discovery", "discovered", "environment",
  "environmental", "weather", "flood", "floods", "drought", "wildfire", "earthquake", "species", "fossil",
  "energy", "electricity", "power grid", "battery", "batteries",
];

const cat = (c: string) => `/latest?cat=${encodeURIComponent(c)}`;
const topic = (t: string) => `/latest?topic=${encodeURIComponent(t)}`;

/** The seven coverage areas, in navigation order. */
export const COVERAGE: Section[] = [
  {
    slug: "geopolitics",
    label: "Geopolitics & International Relations",
    short: "Geopolitics",
    blurb: "Conflicts, diplomacy and the power struggles between states, with the US, Iran and Iraq in focus.",
    rules: [{ categories: ["US–Iran–Iraq", "Conflict & Security", "Diplomacy"] }],
    subs: [
      { label: "US–Iran–Iraq", href: cat("US–Iran–Iraq") },
      { label: "Conflict & security", href: cat("Conflict & Security") },
      { label: "Diplomacy", href: cat("Diplomacy") },
    ],
  },
  {
    slug: "markets",
    label: "Markets & Finance",
    short: "Markets",
    blurb: "Stocks, bonds, currencies and commodities, and the banks and sanctions that move money.",
    rules: [{ categories: ["Sanctions & Banks"] }, { categories: ["Markets & Economy", "Energy & Shipping"], terms: MARKET_TERMS }],
    subs: [
      { label: "Oil", href: topic("Oil") },
      { label: "Sanctions & banks", href: cat("Sanctions & Banks") },
      { label: "Stocks", href: topic("Stocks") },
    ],
  },
  {
    slug: "economy",
    label: "Economy & Public Policy",
    short: "Economy",
    blurb: "Central banks, inflation, trade and the government decisions that shape growth.",
    rules: [{ categories: ["Markets & Economy"], terms: ECON_TERMS }, { categories: ["Policy & Regulation"] }],
    subs: [
      { label: "Federal Reserve", href: topic("Federal Reserve") },
      { label: "Inflation", href: topic("Inflation") },
      { label: "Tech policy", href: cat("Policy & Regulation") },
    ],
  },
  {
    slug: "tech",
    label: "Technology & AI",
    short: "Tech & AI",
    blurb: "AI labs and models, chips and data centres, launches and the rules being written for them.",
    rules: [{ desk: "tech" }],
    subs: [
      { label: "Models & research", href: cat("Models & Research") },
      { label: "Chips & infrastructure", href: cat("Chips & Infrastructure") },
      { label: "Products & launches", href: cat("Products & Launches") },
    ],
  },
  {
    slug: "business",
    label: "Business & Industry",
    short: "Business",
    blurb: "Companies, deals, earnings and leadership: the corporate side of the news.",
    rules: [
      { categories: ["Funding & Deals"] },
      { categories: ["Markets & Economy", "Products & Launches", "Chips & Infrastructure", "Energy & Shipping"], terms: BUSINESS_TERMS },
    ],
    subs: [
      { label: "Funding & deals", href: cat("Funding & Deals") },
      { label: "Nvidia", href: topic("Nvidia") },
      { label: "OpenAI", href: topic("OpenAI") },
    ],
  },
  {
    slug: "india",
    label: "India & South Asia",
    short: "India",
    blurb: "India's policy, economy and diplomacy, and the wider region from Pakistan to Sri Lanka.",
    rules: [{ topic: "India" }, { terms: INDIA_TERMS }],
    subs: [
      { label: "India", href: topic("India") },
      { label: "Rupee", href: topic("Rupee") },
      { label: "Pakistan", href: topic("Pakistan") },
    ],
  },
  {
    slug: "science",
    label: "Science, Energy & Environment",
    short: "Science & Energy",
    blurb: "Oil, gas and power, the shipping lanes that carry them, climate and scientific discovery.",
    rules: [{ categories: ["Energy & Shipping"] }, { terms: SCIENCE_TERMS }],
    subs: [
      { label: "Energy & shipping", href: cat("Energy & Shipping") },
      { label: "Strait of Hormuz", href: topic("Strait of Hormuz") },
      { label: "Climate", href: topic("Climate") },
    ],
  },
];

/** Older section slugs: still valid URLs, no longer in the navigation. */
const LEGACY: Section[] = [
  { slug: "energy", label: "Energy", blurb: "Oil, gas, OPEC, tankers and the shipping lanes that move them.", rules: [{ categories: ["Energy & Shipping"] }], legacy: true },
  {
    slug: "sanctions",
    label: "Sanctions & Banks",
    short: "Sanctions",
    blurb: "Sanctions packages, compliance and the banks caught in between.",
    rules: [{ categories: ["Sanctions & Banks"] }],
    legacy: true,
  },
];

/** Every routable section (navigation shows COVERAGE only). */
export const SECTIONS: Section[] = [...COVERAGE, ...LEGACY];

export const sectionBySlug = (slug?: string) => SECTIONS.find((s) => s.slug === slug);

// Topic shortcuts shown when trending data is thin. Each is a real topic tag the
// summarizer emits; chips only render if stories currently carry the tag.
export const TOPIC_SHORTCUTS = [
  "Iran",
  "Israel",
  "Strait of Hormuz",
  "Sanctions",
  "Oil",
  "Federal Reserve",
  "China",
  "Nvidia",
  "OpenAI",
  "Semiconductors",
];

// Tags that are on nearly every story: useless as "trending".
export const TRENDING_STOPLIST = new Set(["united states", "us", "usa", "artificial intelligence", "ai"]);

export const LABEL_RULES = {
  breaking: "First reported in the last 2 hours and either rated high-importance (4–5) or already covered by 3+ sources.",
  developing: "First reported more than an hour ago and still drawing new reports: 2+ in the last 3 hours.",
};
