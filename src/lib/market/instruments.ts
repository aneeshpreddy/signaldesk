// Market instruments shown by the ticker and the Market Snapshot.
//
// Every instrument declares where its data comes from. Only sources that we have verified are
// (a) reachable without scraping and (b) licensed for redistribution are wired to a provider.
// The rest are listed with `provider: null` and a reason, and the UI shows them as
// "Data unavailable" — never as zero, and never with a made-up value.

export type MarketGroup = "india" | "global" | "metals" | "energy" | "rates" | "fx" | "crypto";
export type ProviderId = "ecb" | "fred" | "coinbase" | "goldapi" | "twelvedata";

export interface Instrument {
  id: string;
  name: string;
  /** Short label for the ticker. */
  short: string;
  group: MarketGroup;
  /** Unit of the value, written out in full (used in titles and for screen readers). */
  unit: string;
  /** Compact unit shown next to the value. */
  unitShort: string;
  /** Number formatting. */
  digits: number;
  /** "%" values (yields) show their change in basis points. */
  isYield?: boolean;
  provider: ProviderId | null;
  /** Provider-specific series key (FRED series id, ECB currency, Coinbase product, gold-api / Twelve Data symbol). */
  series?: string;
  /** Exchange the symbol trades on (credential-gated providers), with its time zone. */
  exchange?: string;
  /**
   * How the value is produced: a real-time trade, a periodically updated price (intraday), or a
   * once-a-day observation.
   */
  cadence?: "realtime" | "intraday" | "daily";
  /** Human description of the benchmark, shown on the snapshot. */
  benchmark: string;
  /** Why there is no data (provider null). */
  unavailable?: string;
  /** Taxonomy node and phrases used to find related coverage (correlation, not causation). */
  node: string;
  via: string[];
}

export interface ProviderInfo {
  id: ProviderId;
  name: string;
  url: string;
  licence: string;
  cadence: string;
  /** Environment variables the adapter needs; all must be set for it to run. */
  env?: string[];
  /** How often the service may call it. */
  refreshMs: number;
  /** What a site operator must obtain before enabling it. */
  requirement?: string;
}

export const PROVIDERS: Record<ProviderId, ProviderInfo> = {
  ecb: {
    id: "ecb",
    name: "European Central Bank reference rates (via Frankfurter)",
    url: "https://www.ecb.europa.eu/stats/policy_and_exchange_rates/euro_reference_exchange_rates/html/index.en.html",
    licence: "ECB statistics may be reused free of charge with the source acknowledged.",
    cadence: "Once per TARGET business day, around 16:00 CET. Cross rates against USD are derived from the euro fixings.",
    refreshMs: 2 * 3600_000,
  },
  fred: {
    id: "fred",
    name: "FRED, Federal Reserve Bank of St. Louis (EIA and Federal Reserve series)",
    url: "https://fred.stlouisfed.org/",
    licence: "The series used are marked “Public Domain: Citation Requested” on FRED (U.S. EIA and Federal Reserve Board data).",
    cadence: "Daily observations, published with a lag of one to several business days.",
    refreshMs: 2 * 3600_000,
  },
  coinbase: {
    id: "coinbase",
    name: "Coinbase Exchange public market data",
    url: "https://docs.cdp.coinbase.com/exchange/reference/exchangerestapi_getproductticker",
    licence: "Public, unauthenticated market-data endpoint; prices are attributed to Coinbase Exchange.",
    cadence: "Last trade on Coinbase Exchange; SignalDesk caches it for up to 5 minutes, so it is shown as delayed.",
    refreshMs: 5 * 60_000,
  },
  goldapi: {
    id: "goldapi",
    name: "gold-api.com (international spot prices)",
    url: "https://gold-api.com/",
    licence:
      "Free API; its terms (§9) state “Commercial use of the API is always permitted, including use in web applications … and third-party websites”. The provider does not disclose its upstream source and gives no accuracy warranty.",
    cadence: "International spot price in US dollars per troy ounce, updated by the provider several times a day; each value carries the provider’s own update time.",
    refreshMs: 30 * 60_000,
  },
  twelvedata: {
    id: "twelvedata",
    name: "Twelve Data",
    url: "https://twelvedata.com/",
    licence:
      "Public display requires a Twelve Data business plan (Venture or above, “External display data access”); non-US exchange data additionally needs exchange approval (NSE, BSE, LSE, JPX). The free Basic plan is “not licensed for commercial use” and may not be shown publicly.",
    cadence: "Quote as reported by Twelve Data for the plan in use; SignalDesk caches it for 15 minutes and never labels it live.",
    env: ["TWELVE_DATA_API_KEY", "TWELVE_DATA_DISPLAY_LICENSED"],
    refreshMs: 15 * 60_000,
    requirement:
      "A Twelve Data business plan with external-display rights, plus the exchange’s own display licence (NSE Indices for Nifty, Nifty Bank and India VIX; BSE for Sensex; FTSE Russell; Nikkei). Then set TWELVE_DATA_API_KEY and TWELVE_DATA_DISPLAY_LICENSED=true.",
  },
};

const NSE =
  "Displaying NSE index values on a public website needs an NSE Data & Analytics / NSE Indices licence (e.g. ₹4.6 lakh a year for a website snapshot feed; delayed and end-of-day products are also licensed). Twelve Data carries the index (adapter ready) but its business plan also requires that exchange approval.";
const BSE =
  "Displaying Sensex on a public website needs a BSE data licence (15-minute-delayed index data for a website is ₹50,000 a year, plus a redistribution licence). Twelve Data carries the index (adapter ready) but its business plan also requires that exchange approval.";
const US_INDEX =
  "No provider we could verify licenses this index for public display at a free or small-site tier: Twelve Data does not list it yet, and the free FRED copy is reprinted with the owner's permission only (FRED states it cannot grant reuse rights).";
const IBJA =
  "IBJA rates are available only through IBJA's paid Rates API, and its terms forbid publishing them on a website without IBJA's written permission. No permission is configured.";

const OIL = [
  "oil", "crude", "opec", "opec+", "brent", "barrel", "refinery", "petrol", "diesel", "oil supply", "oil prices",
  "strait of hormuz", "hormuz", "tanker", "tankers", "red sea", "aramco", "exxon", "chevron",
];
const EQUITY = ["earnings", "federal reserve", "interest rate", "inflation", "gdp", "jobs report", "recession"];

export const INSTRUMENTS: Instrument[] = [
  // India
  { id: "sensex", name: "BSE Sensex", short: "Sensex", group: "india", unit: "index points", unitShort: "pts", digits: 2, provider: "twelvedata", series: "BSESN", exchange: "BSE", cadence: "intraday", benchmark: "S&P BSE Sensex, 30 large BSE-listed companies", unavailable: BSE, node: "markets/indian-markets/sensex", via: ["sensex", "bse", "dalal street", "indian shares", "indian stocks", "indian markets", "rbi", "fii", "fpi"] },
  { id: "nifty50", name: "Nifty 50", short: "Nifty 50", group: "india", unit: "index points", unitShort: "pts", digits: 2, provider: "twelvedata", series: "NSEI", exchange: "NSE", cadence: "intraday", benchmark: "NSE Nifty 50, 50 large NSE-listed companies", unavailable: NSE, node: "markets/indian-markets/nifty-50", via: ["nifty", "nse", "indian shares", "indian stocks", "indian markets", "rbi", "fii", "fpi"] },
  { id: "banknifty", name: "Nifty Bank", short: "Bank Nifty", group: "india", unit: "index points", unitShort: "pts", digits: 2, provider: "twelvedata", series: "NSEBANK", exchange: "NSE", cadence: "intraday", benchmark: "NSE Nifty Bank index", unavailable: NSE, node: "markets/indian-markets/bank-nifty", via: ["bank nifty", "nifty bank", "indian banks", "hdfc bank", "icici", "sbi"] },
  { id: "indiavix", name: "India VIX", short: "India VIX", group: "india", unit: "index points", unitShort: "", digits: 2, provider: "twelvedata", series: "INDIAVIX", exchange: "NSE", cadence: "intraday", benchmark: "NSE volatility index", unavailable: NSE, node: "markets/indian-markets", via: ["volatility", "india vix"] },
  // Global equities
  { id: "spx", name: "S&P 500", short: "S&P 500", group: "global", unit: "index points", unitShort: "pts", digits: 2, provider: null, benchmark: "S&P 500, 500 large US companies", unavailable: US_INDEX, node: "markets/global-markets/us-markets", via: ["s&p 500", "wall street", "us stocks", "us equities", "us shares", "stock market", ...EQUITY] },
  { id: "nasdaq", name: "Nasdaq Composite", short: "Nasdaq", group: "global", unit: "index points", unitShort: "pts", digits: 2, provider: null, benchmark: "Nasdaq Composite", unavailable: US_INDEX, node: "markets/global-markets/us-markets", via: ["nasdaq", "tech stocks", "wall street", ...EQUITY] },
  { id: "dow", name: "Dow Jones Industrial Average", short: "Dow", group: "global", unit: "index points", unitShort: "pts", digits: 2, provider: null, benchmark: "Dow Jones Industrial Average, 30 US blue chips", unavailable: US_INDEX, node: "markets/global-markets/us-markets", via: ["dow jones", "wall street", "blue chip", ...EQUITY] },
  { id: "ftse", name: "FTSE 100", short: "FTSE 100", group: "global", unit: "index points", unitShort: "pts", digits: 2, provider: "twelvedata", series: "FTSE", exchange: "LSE", cadence: "intraday", benchmark: "FTSE 100, 100 large London-listed companies", unavailable: "FTSE Russell licenses index values for public display. Twelve Data carries the index (adapter ready) on a business plan that also requires that approval.", node: "markets/global-markets/european-markets", via: ["ftse", "london stock", "uk stocks", "european stocks", "european equities", "european shares"] },
  { id: "nikkei", name: "Nikkei 225", short: "Nikkei", group: "global", unit: "index points", unitShort: "pts", digits: 2, provider: "twelvedata", series: "N225", exchange: "JPX", cadence: "intraday", benchmark: "Nikkei Stock Average, 225 Tokyo-listed companies", unavailable: "Nikkei Inc. restricts redistribution of index values. Twelve Data carries the index (adapter ready) on a business plan that also requires Nikkei's approval.", node: "markets/global-markets/asian-markets", via: ["nikkei", "japanese stocks", "tokyo stock"] },
  // Precious metals — Indian and international benchmarks are different prices and are kept apart.
  { id: "gold-ibja", name: "Gold 24K (IBJA, India)", short: "Gold ₹", group: "metals", unit: "Indian rupees per 10 grams", unitShort: "₹/10 g", digits: 0, provider: null, benchmark: "India Bullion and Jewellers Association 999 gold rate, ₹ per 10 g", unavailable: IBJA, node: "markets/precious-metals", via: ["gold", "bullion", "jewellery"] },
  { id: "silver-ibja", name: "Silver 999 (IBJA, India)", short: "Silver ₹", group: "metals", unit: "Indian rupees per kilogram", unitShort: "₹/kg", digits: 0, provider: null, benchmark: "India Bullion and Jewellers Association 999 silver rate, ₹ per kg", unavailable: IBJA, node: "markets/precious-metals", via: ["silver", "bullion"] },
  // International spot (not the LBMA auction price and not an Indian price: no conversion to ₹).
  { id: "gold-spot", name: "Gold (international spot)", short: "Gold $", group: "metals", unit: "US dollars per troy ounce", unitShort: "$/oz", digits: 2, provider: "goldapi", series: "XAU", cadence: "intraday", benchmark: "International gold spot price, US$ per troy ounce (gold-api.com). Not an Indian price: excludes import duty and GST.", node: "markets/precious-metals", via: ["gold", "bullion", "safe haven", "safe-haven", "central bank", "central banks", "inflation", "interest rate", "rate cut", "precious metals"] },
  { id: "silver-spot", name: "Silver (international spot)", short: "Silver $", group: "metals", unit: "US dollars per troy ounce", unitShort: "$/oz", digits: 3, provider: "goldapi", series: "XAG", cadence: "intraday", benchmark: "International silver spot price, US$ per troy ounce (gold-api.com). Not an Indian price.", node: "markets/precious-metals", via: ["silver", "bullion"] },
  // Energy (U.S. EIA spot prices, public domain)
  { id: "brent", name: "Brent crude (spot)", short: "Brent", group: "energy", unit: "US dollars per barrel", unitShort: "$/bbl", digits: 2, provider: "fred", series: "DCOILBRENTEU", cadence: "daily", benchmark: "Europe Brent spot price FOB, U.S. EIA", node: "markets/commodities", via: OIL },
  { id: "wti", name: "WTI crude (spot)", short: "WTI", group: "energy", unit: "US dollars per barrel", unitShort: "$/bbl", digits: 2, provider: "fred", series: "DCOILWTICO", cadence: "daily", benchmark: "West Texas Intermediate spot price, Cushing OK, U.S. EIA", node: "markets/commodities", via: OIL },
  { id: "natgas", name: "Natural gas (Henry Hub spot)", short: "Nat gas", group: "energy", unit: "US dollars per million British thermal units", unitShort: "$/MMBtu", digits: 2, provider: "fred", series: "DHHNGSP", cadence: "daily", benchmark: "Henry Hub natural gas spot price, U.S. EIA", node: "markets/commodities", via: ["natural gas", "lng", "gas prices", "gas supply"] },
  // Rates
  { id: "ust10y", name: "US 10-year Treasury yield", short: "US 10Y", group: "rates", unit: "percent", unitShort: "%", digits: 2, isYield: true, provider: "fred", series: "DGS10", cadence: "daily", benchmark: "Market yield on 10-year US Treasuries, constant maturity (Federal Reserve H.15)", node: "markets/bonds", via: ["treasury", "bond yield", "yields", "federal reserve", "fed", "rate hike", "rate cut", "interest rate", "hawkish", "dovish"] },
  // FX (ECB reference rates)
  { id: "usdinr", name: "US dollar / Indian rupee", short: "USD/INR", group: "fx", unit: "Indian rupees per US dollar", unitShort: "₹", digits: 2, provider: "ecb", series: "INR", cadence: "daily", benchmark: "ECB reference rate cross (EUR/INR ÷ EUR/USD)", node: "markets/forex", via: ["rupee", "usd/inr", "dollar", "rbi", "reserve bank of india", "federal reserve", "foreign investment", "fpi", "fii", "capital outflows", "trade deficit", "trade balance", "forex reserves"] },
  { id: "eurusd", name: "Euro / US dollar", short: "EUR/USD", group: "fx", unit: "US dollars per euro", unitShort: "$", digits: 4, provider: "ecb", series: "EUR", cadence: "daily", benchmark: "ECB euro reference rate", node: "markets/forex", via: ["euro", "dollar", "ecb"] },
  { id: "gbpusd", name: "British pound / US dollar", short: "GBP/USD", group: "fx", unit: "US dollars per pound", unitShort: "$", digits: 4, provider: "ecb", series: "GBP", cadence: "daily", benchmark: "ECB reference rate cross (EUR/USD ÷ EUR/GBP)", node: "markets/forex", via: ["sterling", "pound", "bank of england"] },
  { id: "usdjpy", name: "US dollar / Japanese yen", short: "USD/JPY", group: "fx", unit: "Japanese yen per US dollar", unitShort: "¥", digits: 2, provider: "ecb", series: "JPY", cadence: "daily", benchmark: "ECB reference rate cross (EUR/JPY ÷ EUR/USD)", node: "markets/forex", via: ["yen", "bank of japan"] },
  // Crypto
  { id: "btc", name: "Bitcoin", short: "Bitcoin", group: "crypto", unit: "US dollars per bitcoin", unitShort: "$", digits: 0, provider: "coinbase", series: "BTC-USD", cadence: "realtime", benchmark: "Last trade, BTC-USD on Coinbase Exchange", node: "markets/crypto", via: ["bitcoin", "crypto", "btc"] },
  { id: "eth", name: "Ether", short: "Ether", group: "crypto", unit: "US dollars per ether", unitShort: "$", digits: 0, provider: "coinbase", series: "ETH-USD", cadence: "realtime", benchmark: "Last trade, ETH-USD on Coinbase Exchange", node: "markets/crypto", via: ["ethereum", "ether", "crypto"] },
];

export const GROUPS: { id: MarketGroup; label: string }[] = [
  { id: "india", label: "Indian markets" },
  { id: "global", label: "Global equities" },
  { id: "metals", label: "Precious metals" },
  { id: "energy", label: "Energy" },
  { id: "rates", label: "Rates" },
  { id: "fx", label: "Currencies" },
  { id: "crypto", label: "Crypto" },
];

export const instrumentById = (id: string) => INSTRUMENTS.find((i) => i.id === id);
