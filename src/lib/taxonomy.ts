// SignalDesk news taxonomy: the single source of truth for desks and subcategories.
// Node ids are their URL paths ("geopolitics/middle-east/iran") and never change once published;
// the `taxonomy` table is synced from this file (scripts/taxonomy.ts) so SQL can join on it.
//
// Classification (src/lib/classify.ts) is deterministic: it scores each node against the story's
// headline, summary, topic tags, LLM category and extracted countries. Match rules live here so
// editors tune one file. Terms are whole-word, case-insensitive; a leading "=" makes one
// case-sensitive (e.g. "=US").

export type DeskId = "geopolitics" | "markets" | "economy" | "technology" | "business" | "india" | "science";

export interface NodeRules {
  /** Words/phrases in headline (strong), summary/impact (weak). */
  terms?: string[];
  /** Exact topic tags (case-insensitive), a strong signal. */
  topics?: string[];
  /** LLM categories (see config.ts DESKS) with a weight. */
  categories?: Record<string, number>;
  /** ISO country codes; any one present adds weight. */
  countries?: string[];
  /** All of these countries must be present (e.g. US–China). */
  allCountries?: string[];
  /** Node only qualifies when one of these countries is present (e.g. India desk). */
  gate?: string[];
  /** Phrases blanked out before this node's terms are matched (e.g. "central bank" for Banking). */
  exclude?: string[];
}

export interface TaxNode extends NodeRules {
  id: string;
  slug: string;
  parent: string | null;
  label: string;
  /** Short label for navigation chips and breadcrumbs. */
  short?: string;
  description: string;
  children?: TaxNode[];
}

type Def = Omit<TaxNode, "id" | "parent" | "children"> & { children?: Def[] };

const SOUTH_ASIA = ["IN", "PK", "BD", "LK", "NP", "BT", "MV", "AF"];
const DATA_CENTRES = ["data center", "data centers", "data centre", "data centres"];

const DEFS: (Def & { slug: DeskId; icon: string })[] = [
  {
    slug: "geopolitics",
    label: "Geopolitics & International Relations",
    short: "Geopolitics",
    icon: "globe",
    description: "Conflicts, diplomacy and the contest between states: who is moving, where, and what it changes.",
    categories: { "US–Iran–Iraq": 3, "Conflict & Security": 3, Diplomacy: 3, "Sanctions & Banks": 1 },
    children: [
      {
        slug: "middle-east",
        label: "Middle East",
        description: "Iran, Iraq, Israel and the Palestinian territories, and the Gulf states.",
        terms: ["middle east", "hezbollah", "houthi", "houthis", "yemen", "syria", "syrian", "lebanon", "red sea", "persian gulf"],
        categories: { "US–Iran–Iraq": 3 },
        countries: ["SY", "LB", "YE", "JO"],
        children: [
          {
            slug: "iran",
            label: "Iran",
            description: "Iran's government, nuclear programme, economy and its standoff with the US and Israel.",
            terms: ["iran", "iranian", "iranians", "tehran", "khamenei", "irgc", "revolutionary guard", "pezeshkian", "araghchi"],
            topics: ["Iran"],
            countries: ["IR"],
          },
          {
            slug: "iraq",
            label: "Iraq",
            description: "Iraq's politics, oil exports, militias and relations with Washington and Tehran.",
            terms: ["iraq", "iraqi", "baghdad", "basra", "basrah", "erbil", "kurdistan"],
            topics: ["Iraq"],
            countries: ["IQ"],
          },
          {
            slug: "israel-palestine",
            label: "Israel and Palestine",
            short: "Israel–Palestine",
            description: "Israel, Gaza and the West Bank: the war, the politics and the diplomacy around them.",
            terms: ["israel", "israeli", "netanyahu", "gaza", "west bank", "hamas", "palestinian", "palestinians", "knesset", "idf"],
            topics: ["Israel", "Gaza", "Hamas"],
            countries: ["IL", "PS"],
          },
          {
            slug: "gulf-states",
            label: "Gulf States",
            description: "Saudi Arabia, the UAE, Qatar and their neighbours, and the Strait of Hormuz.",
            terms: ["saudi", "saudi arabia", "riyadh", "uae", "united arab emirates", "abu dhabi", "dubai", "qatar", "doha", "kuwait", "bahrain", "oman", "gcc", "strait of hormuz", "hormuz"],
            topics: ["Strait of Hormuz", "Saudi Arabia", "Qatar"],
            countries: ["SA", "AE", "QA", "KW", "BH", "OM"],
          },
        ],
      },
      {
        slug: "us-foreign-policy",
        label: "US Foreign Policy",
        description: "The White House, State Department and Pentagon in the world.",
        terms: ["state department", "secretary of state", "rubio", "pentagon", "white house", "trump administration", "us envoy", "u.s. envoy", "witkoff", "us military", "u.s. military", "us troops", "u.s. troops"],
        topics: ["Marco Rubio", "Pentagon"],
      },
      {
        slug: "us-china",
        label: "US–China Relations",
        short: "US–China",
        description: "Trade, technology and security between Washington and Beijing.",
        terms: ["us-china", "u.s.-china", "sino-american", "washington and beijing", "beijing and washington", "trade war"],
        allCountries: ["US", "CN"],
      },
      {
        slug: "russia-ukraine",
        label: "Russia–Ukraine",
        description: "The war in Ukraine, peace efforts and Russia's relations with the West.",
        terms: ["russia", "russian", "ukraine", "ukrainian", "kremlin", "putin", "zelensky", "zelenskyy", "kyiv", "moscow", "donbas", "crimea"],
        topics: ["Russia", "Ukraine"],
        countries: ["RU", "UA"],
      },
      {
        slug: "europe-nato",
        label: "Europe and NATO",
        description: "The EU, NATO and European governments.",
        terms: ["nato", "european union", "european commission", "european council", "brussels", "macron", "merz", "starmer", "von der leyen", "=EU"],
        topics: ["NATO", "Europe"],
        countries: ["GB", "DE", "FR", "IT", "PL", "ES", "NL", "BE"],
      },
      {
        slug: "indo-pacific",
        label: "Indo-Pacific",
        description: "China, Taiwan, the Koreas, Japan, Southeast Asia and Australia.",
        terms: ["indo-pacific", "south china sea", "taiwan", "taipei", "north korea", "pyongyang", "south korea", "seoul", "aukus", "asean", "philippines"],
        topics: ["Taiwan", "North Korea", "South Korea", "Japan", "China"],
        countries: ["CN", "TW", "KP", "KR", "JP", "PH", "AU", "VN", "ID", "MY", "SG"],
      },
      {
        slug: "south-asia",
        label: "South Asia and Regional Relations",
        short: "South Asia",
        description: "Pakistan, Afghanistan, Bangladesh, Sri Lanka and their relations with India and the world.",
        terms: ["pakistan", "afghanistan", "taliban", "bangladesh", "sri lanka", "nepal", "kashmir", "line of control"],
        countries: ["PK", "AF", "BD", "LK", "NP"],
      },
      {
        slug: "diplomacy",
        label: "International Diplomacy",
        short: "Diplomacy",
        description: "Talks, summits, envoys and agreements.",
        terms: ["talks", "summit", "diplomatic", "diplomacy", "diplomat", "diplomats", "envoy", "negotiations", "negotiators", "peace deal", "peace talks", "foreign minister", "ambassador", "bilateral"],
        categories: { Diplomacy: 3 },
      },
      {
        slug: "conflicts-security",
        label: "Conflicts and Security",
        short: "Conflict & security",
        description: "Wars, strikes, militaries and security threats.",
        terms: ["strike", "strikes", "airstrike", "airstrikes", "missile", "missiles", "drone", "drones", "attack", "attacks", "troops", "military", "war", "ceasefire", "killed", "militants", "militia", "militias", "navy", "naval", "terror", "terrorist", "insurgents", "warship", "warships"],
        categories: { "Conflict & Security": 3 },
        topics: ["Military", "Defense"],
      },
      {
        slug: "sanctions",
        label: "Sanctions and Trade Restrictions",
        short: "Sanctions",
        description: "Sanctions, export controls and embargoes, and who they hit.",
        terms: ["sanction", "sanctions", "sanctioned", "ofac", "export controls", "export control", "embargo", "blacklist", "blacklisted", "asset freeze", "shadow fleet"],
        topics: ["Sanctions"],
        categories: { "Sanctions & Banks": 2 },
      },
      {
        slug: "alliances",
        label: "Global Alliances and Organizations",
        short: "Alliances",
        description: "The UN, NATO, the G7 and G20, BRICS and other international bodies.",
        terms: ["united nations", "security council", "g7", "g20", "brics", "african union", "iaea", "nuclear watchdog", "world health organization", "=UN"],
        topics: ["United Nations", "NATO"],
      },
    ],
  },
  {
    slug: "markets",
    label: "Markets & Finance",
    short: "Markets",
    icon: "chart",
    description: "Stocks, bonds, currencies and commodities, and the institutions that move money.",
    categories: { "Markets & Economy": 2, "Sanctions & Banks": 1, "Energy & Shipping": 1 },
    children: [
      {
        slug: "indian-markets",
        label: "Indian Equity Markets",
        short: "Indian markets",
        description: "Sensex, Nifty and the stocks and sectors behind them.",
        terms: ["dalal street", "sebi", "indian shares", "indian stocks", "indian equities", "=NSE", "=BSE"],
        children: [
          { slug: "sensex", label: "Sensex", description: "The BSE Sensex and its 30 constituents.", terms: ["sensex"] },
          { slug: "nifty-50", label: "Nifty 50", description: "The NSE Nifty 50 index.", terms: ["nifty", "nifty 50", "nifty50"], exclude: ["bank nifty", "nifty bank"] },
          { slug: "bank-nifty", label: "Bank Nifty", description: "India's banking index.", terms: ["bank nifty", "nifty bank"] },
          { slug: "sectoral-indices", label: "Sectoral Indices", description: "IT, auto, pharma, metal and other sector indices.", terms: ["nifty it", "nifty auto", "nifty pharma", "nifty metal", "nifty fmcg", "sectoral indices", "sectoral index"] },
        ],
      },
      {
        slug: "global-markets",
        label: "Global Equity Markets",
        short: "Global markets",
        description: "Equity markets in the US, Europe and Asia.",
        terms: ["stocks", "equities", "stock market", "stock markets", "global markets", "selloff", "sell-off", "rally", "share prices"],
        topics: ["Stocks", "Wall Street"],
        children: [
          { slug: "us-markets", label: "US Markets", description: "Wall Street: the S&P 500, Nasdaq and Dow.", terms: ["wall street", "s&p 500", "nasdaq", "dow jones", "the dow", "nyse", "russell 2000"], topics: ["Wall Street"] },
          { slug: "european-markets", label: "European Markets", description: "The FTSE, DAX, CAC and Stoxx 600.", terms: ["ftse", "stoxx", "dax", "cac 40", "european shares", "european stocks"] },
          { slug: "asian-markets", label: "Asian Markets", description: "The Nikkei, Hang Seng, Kospi and mainland Chinese markets.", terms: ["nikkei", "hang seng", "kospi", "shanghai composite", "asian shares", "asian stocks", "asx", "topix"] },
        ],
      },
      {
        slug: "banking",
        label: "Banking and Financial Institutions",
        short: "Banking",
        description: "Banks, lenders, asset managers and regulators of finance.",
        terms: ["banks", "banking", "lender", "lenders", "jpmorgan", "goldman sachs", "morgan stanley", "citigroup", "hsbc", "ubs", "deutsche bank", "bnp paribas", "bank of america", "wells fargo", "barclays", "julius baer", "blackrock", "hedge fund", "hedge funds"],
        topics: ["JPMorgan Chase", "Goldman Sachs", "Morgan Stanley", "Banking", "Deutsche Bank", "UBS", "BNP Paribas", "Bank of America", "Hedge Funds"],
        categories: { "Sanctions & Banks": 2 },
        exclude: ["central bank", "central banks", "world bank", "west bank", "reserve bank", "bank of england", "bank of japan"],
      },
      {
        slug: "bonds",
        label: "Bonds and Fixed Income",
        short: "Bonds",
        description: "Government and corporate debt, and the yields that set borrowing costs.",
        terms: ["bond", "bonds", "bond yields", "treasury yields", "treasuries", "gilts", "gilt", "bund", "bunds", "fixed income", "10-year", "yield curve"],
        topics: ["Bonds"],
      },
      {
        slug: "forex",
        label: "Foreign Exchange",
        short: "Currencies",
        description: "The dollar, rupee, euro, yen and other currencies.",
        terms: ["currency", "currencies", "dollar index", "us dollar", "rupee", "yen", "euro", "sterling", "yuan", "renminbi", "forex", "exchange rate", "foreign exchange"],
        topics: ["Rupee", "US Dollar"],
        exclude: ["billion-dollar", "million-dollar", "trillion-dollar"],
      },
      {
        slug: "precious-metals",
        label: "Gold and Precious Metals",
        short: "Gold & silver",
        description: "Gold, silver and platinum prices and the forces behind them.",
        terms: ["gold", "silver", "platinum", "precious metals", "bullion"],
        topics: ["Gold", "Silver"],
        exclude: ["gold standard", "golden"],
      },
      {
        slug: "commodities",
        label: "Oil, Gas and Commodities",
        short: "Oil & commodities",
        description: "Crude oil, natural gas, metals and farm commodities.",
        terms: ["oil", "crude", "brent", "wti", "natural gas", "lng", "opec", "opec+", "copper", "aluminium", "aluminum", "wheat", "cocoa", "coffee", "sugar", "soybeans", "corn", "commodities", "commodity", "iron ore", "barrel", "barrels", "oil prices", "tanker", "tankers"],
        topics: ["Oil", "OPEC", "Natural Gas", "Energy"],
        categories: { "Energy & Shipping": 2 },
      },
      {
        slug: "crypto",
        label: "Cryptocurrency and Digital Assets",
        short: "Crypto",
        description: "Bitcoin, stablecoins and the companies and rules around them.",
        terms: ["bitcoin", "crypto", "cryptocurrency", "cryptocurrencies", "ethereum", "stablecoin", "stablecoins", "digital assets", "blockchain", "coinbase", "binance", "polymarket"],
        topics: ["Bitcoin", "Cryptocurrency", "Polymarket"],
      },
      {
        slug: "earnings",
        label: "Corporate Earnings and Market Events",
        short: "Earnings",
        description: "Quarterly results, guidance, dividends and buybacks.",
        terms: ["earnings", "quarterly results", "quarterly profit", "quarterly revenue", "profit warning", "earnings guidance", "profit guidance", "beat estimates", "missed estimates", "dividend", "buyback", "share buyback", "market cap", "market value"],
      },
    ],
  },
  {
    slug: "economy",
    label: "Economy & Public Policy",
    short: "Economy",
    icon: "bank",
    description: "Central banks, inflation, trade and the government decisions that shape growth.",
    categories: { "Markets & Economy": 2, "Policy & Regulation": 1 },
    children: [
      {
        slug: "central-banks",
        label: "Central Banks",
        description: "The RBI, Federal Reserve, ECB, Bank of England and their peers.",
        terms: ["central bank", "central banks", "monetary policy committee", "central banker", "central bankers"],
        children: [
          { slug: "rbi", label: "RBI", description: "The Reserve Bank of India.", terms: ["rbi", "reserve bank of india", "sanjay malhotra"], topics: ["RBI", "Reserve Bank of India"] },
          { slug: "federal-reserve", label: "Federal Reserve", description: "The US Federal Reserve and the FOMC.", terms: ["federal reserve", "fomc", "powell", "the fed", "=Fed", "fed chair"], topics: ["Federal Reserve"] },
          { slug: "ecb", label: "ECB", description: "The European Central Bank.", terms: ["ecb", "european central bank", "lagarde"], topics: ["ECB", "European Central Bank"] },
          { slug: "bank-of-england", label: "Bank of England", description: "The UK's central bank.", terms: ["bank of england", "=BoE", "andrew bailey"], topics: ["Bank of England"] },
        ],
      },
      {
        slug: "interest-rates",
        label: "Monetary Policy and Interest Rates",
        short: "Interest rates",
        description: "Rate decisions, guidance and the cost of money.",
        terms: ["interest rate", "interest rates", "rate cut", "rate cuts", "rate hike", "rate hikes", "monetary policy", "policy rate", "repo rate", "basis points", "rate decision", "borrowing costs"],
        topics: ["Interest Rates"],
      },
      {
        slug: "inflation-employment",
        label: "Inflation and Employment",
        short: "Inflation & jobs",
        description: "Prices, wages and the jobs market.",
        terms: ["inflation", "cpi", "consumer prices", "unemployment", "jobless", "payrolls", "jobs report", "wages", "employment", "labour market", "labor market", "hiring", "cost of living"],
        topics: ["Inflation"],
      },
      {
        slug: "fiscal-policy",
        label: "Fiscal Policy and Government Budgets",
        short: "Fiscal policy",
        description: "Budgets, spending, deficits and finance ministries.",
        terms: ["budget", "deficit", "fiscal", "government spending", "stimulus", "shutdown", "spending bill", "finance minister", "treasury secretary", "bessent", "sitharaman"],
      },
      {
        slug: "trade",
        label: "International Trade",
        short: "Trade",
        description: "Tariffs, trade deals, exports and imports.",
        terms: ["tariff", "tariffs", "trade deal", "trade talks", "trade war", "exports", "imports", "trade deficit", "trade surplus", "wto", "free trade", "trade agreement"],
        topics: ["Tariffs", "Trade"],
      },
      {
        slug: "imf-world-bank",
        label: "IMF and World Bank",
        short: "IMF & World Bank",
        description: "The International Monetary Fund, World Bank and development lenders.",
        terms: ["imf", "international monetary fund", "world bank", "asian development bank"],
        topics: ["IMF", "World Bank"],
      },
      {
        slug: "sovereign-debt",
        label: "Debt and Sovereign Risk",
        short: "Sovereign debt",
        description: "Government debt, ratings, defaults and bailouts.",
        terms: ["sovereign debt", "debt ceiling", "default", "credit rating", "downgrade", "downgraded", "moody's", "fitch", "bailout", "debt restructuring", "public debt"],
        topics: ["Fitch Ratings"],
      },
      {
        slug: "indicators",
        label: "Economic Indicators",
        short: "Indicators",
        description: "GDP, PMIs, retail sales and other data releases.",
        terms: ["gdp", "economic growth", "recession", "pmi", "retail sales", "industrial output", "industrial production", "consumer confidence", "economic data", "factory output"],
      },
      {
        slug: "tax-regulation",
        label: "Taxation and Regulation",
        short: "Tax & regulation",
        description: "Tax policy, regulators, antitrust and new rules for business and technology.",
        terms: ["tax", "taxes", "taxation", "regulation", "regulations", "regulator", "regulators", "regulatory", "antitrust", "competition authority", "=FTC", "=SEC", "legislation", "ai act", "digital markets act", "lawmakers"],
        categories: { "Policy & Regulation": 3 },
      },
    ],
  },
  {
    slug: "technology",
    label: "Technology & AI",
    short: "Technology",
    icon: "chip",
    description: "AI labs and models, chips and data centres, big tech, security and the rules being written for them.",
    categories: { "Models & Research": 3, "Products & Launches": 3, "Chips & Infrastructure": 3, "Policy & Regulation": 1, "Funding & Deals": 1 },
    children: [
      {
        slug: "artificial-intelligence",
        label: "Artificial Intelligence and LLMs",
        short: "AI & LLMs",
        description: "Large language models, AI labs and the race between them.",
        terms: ["artificial intelligence", "=AI", "llm", "llms", "large language model", "chatbot", "chatbots", "chatgpt", "gpt", "claude", "generative ai", "openai", "anthropic", "deepmind", "mistral", "deepseek", "=xAI", "grok", "agi", "copilot", "gemini"],
        topics: ["Artificial Intelligence", "OpenAI", "Anthropic", "ChatGPT", "Google Gemini", "DeepSeek", "Mistral", "AI"],
      },
      {
        slug: "ai-research-products",
        label: "AI Research and Products",
        short: "AI research & products",
        description: "New models, benchmarks, papers and AI product launches.",
        terms: ["benchmark", "benchmarks", "research paper", "open-source", "open source", "open-weight", "ai agent", "ai agents", "reasoning model", "new model", "launches", "unveils"],
        categories: { "Models & Research": 3, "Products & Launches": 3 },
      },
      {
        slug: "semiconductors",
        label: "Semiconductors and Chips",
        short: "Chips",
        description: "Chip design, manufacturing and the companies and controls around them.",
        terms: ["chip", "chips", "semiconductor", "semiconductors", "chipmaker", "chipmakers", "nvidia", "tsmc", "=AMD", "intel", "sk hynix", "micron", "asml", "broadcom", "qualcomm", "gpu", "gpus", "foundry", "foundries"],
        topics: ["Semiconductors", "Nvidia", "TSMC", "AMD", "Broadcom", "SK Hynix"],
        categories: { "Chips & Infrastructure": 3 },
      },
      {
        slug: "big-tech",
        label: "Big Tech",
        description: "Google, Apple, Microsoft, Amazon, Meta and their peers.",
        terms: ["google", "alphabet", "apple", "microsoft", "amazon", "meta", "facebook", "instagram", "whatsapp", "big tech", "netflix"],
        topics: ["Google", "Apple", "Microsoft", "Amazon", "Meta"],
      },
      {
        slug: "software-cloud",
        label: "Software and Cloud",
        short: "Software & cloud",
        description: "Enterprise software, cloud platforms and data centres.",
        terms: ["software", "cloud", "saas", "aws", "azure", "google cloud", "oracle", "salesforce", "cloudflare", "vercel", ...DATA_CENTRES],
        topics: ["Cloudflare", "Data Centers", "Vercel", "Oracle"],
      },
      {
        slug: "cybersecurity",
        label: "Cybersecurity",
        description: "Hacks, breaches, ransomware and the security industry.",
        terms: ["cyber", "cybersecurity", "cyberattack", "hack", "hacked", "hackers", "hacking", "ransomware", "data breach", "malware", "vulnerability", "palo alto networks", "crowdstrike", "phishing", "spyware"],
        topics: ["Cybersecurity", "Palo Alto Networks"],
      },
      {
        slug: "startups-emerging",
        label: "Startups and Emerging Technology",
        short: "Startups & emerging tech",
        description: "Young companies and frontier technologies like quantum computing.",
        terms: ["startup", "startups", "y combinator", "quantum", "quantum computing", "emerging technology", "deep tech"],
        topics: ["Y Combinator"],
      },
      {
        slug: "robotics",
        label: "Robotics and Automation",
        short: "Robotics",
        description: "Robots, autonomous vehicles and industrial automation.",
        terms: ["robot", "robots", "robotics", "automation", "humanoid", "autonomous", "self-driving", "robotaxi", "robotaxis", "waymo"],
      },
      {
        slug: "space-tech",
        label: "Space Technology",
        short: "Space tech",
        description: "Rockets, satellites and the commercial space industry.",
        terms: ["spacex", "starlink", "blue origin", "rocket", "rockets", "satellite", "satellites", "orbit", "orbital", "space agency"],
        topics: ["SpaceX"],
      },
    ],
  },
  {
    slug: "business",
    label: "Business & Industry",
    short: "Business",
    icon: "briefcase",
    description: "Companies, deals, earnings and leadership: the corporate side of the news.",
    categories: { "Funding & Deals": 3, "Products & Launches": 1 },
    children: [
      {
        slug: "corporate",
        label: "Corporate Developments",
        short: "Corporate",
        description: "Leadership changes, restructurings, lawsuits and strategy.",
        terms: ["=CEO", "chief executive", "board", "layoffs", "job cuts", "restructuring", "shareholders", "resigns", "appointed", "lawsuit", "settlement", "executive pay", "salary"],
      },
      {
        slug: "startups-vc",
        label: "Startups and Venture Capital",
        short: "Startups & VC",
        description: "Funding rounds, valuations and the investors behind them.",
        terms: ["venture capital", "=VC", "series a", "series b", "series c", "series d", "seed round", "funding round", "raises", "valuation", "unicorn", "sequoia", "andreessen", "a16z", "y combinator"],
        topics: ["Sequoia", "Y Combinator"],
        categories: { "Funding & Deals": 2 },
      },
      {
        slug: "mergers-acquisitions",
        label: "Mergers and Acquisitions",
        short: "M&A",
        description: "Takeovers, mergers, stake sales and buyouts.",
        terms: ["merger", "mergers", "acquisition", "acquisitions", "acquire", "acquires", "acquired", "takeover", "buyout", "agreed to buy", "deal to buy", "to buy", "stake"],
      },
      {
        slug: "ipos-fundraising",
        label: "IPOs and Fundraising",
        short: "IPOs",
        description: "Listings, share sales and capital raising.",
        terms: ["=IPO", "ipos", "initial public offering", "goes public", "go public", "public offering", "share sale", "fundraising", "raise capital", "listing"],
      },
      {
        slug: "banking-business",
        label: "Banking Business",
        description: "Dealmaking, wealth management, private equity and fintech.",
        terms: ["investment bank", "investment banking", "dealmaking", "wealth management", "asset manager", "asset managers", "private equity", "private credit", "fintech", "payments"],
      },
      {
        slug: "energy-infrastructure",
        label: "Energy and Infrastructure",
        short: "Energy & infrastructure",
        description: "Oil majors, utilities, pipelines, power and data-centre buildouts.",
        terms: ["power plant", "pipeline", "pipelines", "refinery", "refineries", "infrastructure", "utility", "utilities", "oil major", "shell", "=BP", "chevron", "exxon", "aramco", "totalenergies", ...DATA_CENTRES],
        topics: ["Shell", "BP", "Chevron"],
      },
      {
        slug: "manufacturing",
        label: "Manufacturing",
        description: "Factories, autos, steel and industrial production.",
        terms: ["manufacturing", "manufacturer", "manufacturers", "factory", "factories", "automaker", "automakers", "carmaker", "carmakers", "steel", "industrial"],
      },
      {
        slug: "supply-chains",
        label: "Supply Chains and Logistics",
        short: "Supply chains",
        description: "Shipping, freight, ports and the routes goods travel.",
        terms: ["supply chain", "supply chains", "shipping", "logistics", "freight", "container", "containers", "ports", "shipping lanes", "suez", "tanker", "tankers"],
        categories: { "Energy & Shipping": 1 },
      },
      {
        slug: "global-companies",
        label: "Global Companies",
        description: "Multinationals and the world's largest listed companies.",
        terms: ["multinational", "multinationals", "conglomerate", "fortune 500", "largest company", "most valuable company"],
      },
    ],
  },
  {
    slug: "india",
    label: "India & South Asia",
    short: "India",
    icon: "india",
    description: "India's politics, economy, markets and diplomacy, and the wider region from Pakistan to Sri Lanka.",
    gate: SOUTH_ASIA,
    terms: ["india", "indian", "new delhi", "modi"],
    topics: ["India"],
    countries: ["IN"],
    exclude: ["indian ocean"],
    children: [
      {
        slug: "politics",
        label: "Indian Politics and Governance",
        short: "Politics",
        description: "The government, Parliament, states and elections.",
        gate: ["IN"],
        terms: ["modi", "=BJP", "lok sabha", "rajya sabha", "parliament", "chief minister", "election commission", "rahul gandhi", "amit shah", "indian national congress", "election", "elections"],
      },
      {
        slug: "economy",
        label: "Indian Economy",
        short: "Economy",
        description: "Growth, inflation, trade and policy in India.",
        gate: ["IN"],
        terms: ["gdp", "inflation", "economy", "economic", "growth", "budget", "exports", "imports", "trade", "fdi", "investment", "investments", "trade deal"],
      },
      {
        slug: "rbi-banking",
        label: "RBI and Banking",
        short: "RBI & banking",
        description: "The Reserve Bank and India's banks and lenders.",
        gate: ["IN"],
        terms: ["rbi", "reserve bank of india", "hdfc bank", "=SBI", "state bank of india", "icici", "kotak", "axis bank", "banks", "banking", "lender", "lenders", "repo rate"],
      },
      {
        slug: "markets",
        label: "Indian Markets",
        short: "Markets",
        description: "Sensex, Nifty, the rupee and Indian listed companies.",
        gate: ["IN"],
        terms: ["sensex", "nifty", "=NSE", "=BSE", "sebi", "dalal street", "rupee", "indian shares", "indian stocks", "stocks", "shares"],
        topics: ["Rupee"],
      },
      {
        slug: "infrastructure",
        label: "Infrastructure and Development",
        short: "Infrastructure",
        description: "Roads, railways, ports, power and urban development.",
        gate: ["IN"],
        terms: ["infrastructure", "railway", "railways", "highway", "highways", "airport", "airports", "port", "ports", "metro", "power plant", "steel", "development"],
      },
      {
        slug: "foreign-relations",
        label: "Foreign Relations",
        description: "India's diplomacy and partnerships.",
        gate: ["IN"],
        terms: ["external affairs", "jaishankar", "foreign minister", "foreign secretary", "bilateral", "summit", "diplomatic", "trade deal", "strategic partnership", "visit"],
      },
      {
        slug: "india-china",
        label: "India–China Relations",
        short: "India–China",
        description: "The border, trade and rivalry between India and China.",
        allCountries: ["IN", "CN"],
      },
      {
        slug: "india-pakistan",
        label: "India–Pakistan Relations",
        short: "India–Pakistan",
        description: "Security, Kashmir and diplomacy between India and Pakistan.",
        allCountries: ["IN", "PK"],
      },
      {
        slug: "neighbours",
        label: "Neighbouring Countries",
        short: "Neighbours",
        description: "Pakistan, Bangladesh, Sri Lanka, Nepal, Bhutan, the Maldives and Afghanistan.",
        gate: ["PK", "BD", "LK", "NP", "BT", "MV", "AF"],
        countries: ["PK", "BD", "LK", "NP", "BT", "MV", "AF"],
      },
    ],
  },
  {
    slug: "science",
    label: "Science, Energy & Environment",
    short: "Science & Energy",
    icon: "leaf",
    description: "Energy security, the shift to clean power, climate and scientific discovery.",
    categories: { "Energy & Shipping": 2 },
    children: [
      {
        slug: "research",
        label: "Scientific Research",
        short: "Research",
        description: "Discoveries, studies and the institutions behind them.",
        terms: ["study", "researchers", "scientists", "scientific", "nobel prize", "peer-reviewed", "discovery", "discovered", "journal nature", "physicists"],
        topics: ["Nobel Prize"],
      },
      {
        slug: "climate",
        label: "Climate Change",
        short: "Climate",
        description: "Warming, extreme weather and climate diplomacy.",
        terms: ["climate", "climate change", "global warming", "warming", "emissions", "carbon", "el nino", "el niño", "la nina", "heatwave", "drought", "floods", "wildfire", "wildfires", "greenhouse gas", "cop30", "cop31"],
        topics: ["El Nino", "Climate Change"],
      },
      {
        slug: "renewables",
        label: "Renewable Energy",
        short: "Renewables",
        description: "Solar, wind, batteries, EVs and hydrogen.",
        terms: ["renewable", "renewables", "solar", "wind farm", "wind power", "offshore wind", "battery", "batteries", "electric vehicle", "electric vehicles", "=EV", "=EVs", "hydrogen", "clean energy", "geothermal"],
      },
      {
        slug: "nuclear",
        label: "Nuclear Energy",
        description: "Nuclear power, reactors and fuel.",
        terms: ["nuclear power", "nuclear energy", "nuclear plant", "nuclear reactor", "reactor", "reactors", "small modular", "=SMR", "=SMRs", "uranium"],
      },
      {
        slug: "energy-security",
        label: "Oil and Energy Security",
        short: "Energy security",
        description: "Oil and gas supply, chokepoints, reserves and outages.",
        terms: ["energy security", "energy crisis", "oil supply", "oil supplies", "fuel supply", "strategic petroleum reserve", "power outage", "blackout", "energy imports", "gas supply", "strait of hormuz", "hormuz", "lng", "refinery", "oil exports", "crude exports"],
        topics: ["Strait of Hormuz", "Energy", "Natural Gas"],
        categories: { "Energy & Shipping": 3 },
      },
      {
        slug: "space",
        label: "Space and Astronomy",
        short: "Space",
        description: "Missions, telescopes and discoveries beyond Earth.",
        terms: ["nasa", "=ESA", "isro", "astronomy", "astronomers", "telescope", "asteroid", "mars", "james webb", "galaxy", "comet", "astronaut", "astronauts", "moon landing", "lunar"],
      },
      {
        slug: "health",
        label: "Healthcare Research",
        short: "Health",
        description: "Medicines, trials, disease and public health.",
        terms: ["vaccine", "vaccines", "cancer", "disease", "clinical trial", "clinical trials", "pandemic", "virus", "outbreak", "world health organization", "=FDA", "alzheimer's", "obesity", "weight-loss", "drugmaker", "drugmakers"],
      },
      {
        slug: "environmental-policy",
        label: "Environmental Policy",
        short: "Environment",
        description: "Pollution, conservation and climate rules.",
        terms: ["environmental", "=EPA", "pollution", "deforestation", "biodiversity", "net zero", "net-zero", "paris agreement", "carbon tax", "emissions target", "emissions targets", "conservation"],
      },
    ],
  },
];

// ---------------------------------------------------------------------------- build the tree

function build(d: Def, parent: string | null): TaxNode {
  const id = parent ? `${parent}/${d.slug}` : d.slug;
  const { children, ...rest } = d;
  return { ...rest, id, parent, children: children?.map((c) => build(c, id)) };
}

export const DESK_ICONS: Record<DeskId, string> = Object.fromEntries(DEFS.map((d) => [d.slug, d.icon])) as Record<DeskId, string>;
export const TAXONOMY: TaxNode[] = DEFS.map((d) => {
  const { icon, ...rest } = d;
  void icon;
  return build(rest, null);
});
export const DESK_IDS = TAXONOMY.map((n) => n.id as DeskId);

const flat: TaxNode[] = [];
const walk = (n: TaxNode) => {
  flat.push(n);
  n.children?.forEach(walk);
};
TAXONOMY.forEach(walk);
export const ALL_NODES = flat;
const BY_ID = new Map(flat.map((n) => [n.id, n]));

export const nodeById = (id: string | null | undefined) => (id ? BY_ID.get(id) : undefined);
export const nodeHref = (id: string) => `/${id}`;
export const nodeShort = (n: TaxNode) => n.short ?? n.label;
export const deskOf = (id: string) => BY_ID.get(id.split("/")[0])!;

/** Root-to-node chain, for breadcrumbs. */
export function ancestry(id: string): TaxNode[] {
  const out: TaxNode[] = [];
  for (let n = BY_ID.get(id); n; n = n.parent ? BY_ID.get(n.parent) : undefined) out.unshift(n);
  return out;
}

/** Node ids under a node, including itself. */
export function subtreeIds(id: string): string[] {
  const n = BY_ID.get(id);
  if (!n) return [];
  const out: string[] = [];
  const w = (x: TaxNode) => {
    out.push(x.id);
    x.children?.forEach(w);
  };
  w(n);
  return out;
}

// ---------------------------------------------------------------------------- cross-desk implications
// Curated, general relationships between areas, used by Related Coverage to suggest *potential*
// implications (never presented as established links). Each reason must be a well-established,
// general fact, not a claim about a specific story.
export interface Implication {
  from: string;
  to: string;
  reason: string;
  /** The related story must mention one of these (whole word, headline/summary/tags) to be shown. */
  via: string[];
}

const OIL = ["oil", "crude", "brent", "opec", "lng", "natural gas", "fuel", "tanker", "tankers", "barrel", "barrels", "energy"];

export const IMPLICATIONS: Implication[] = [
  { from: "geopolitics/middle-east", to: "markets/commodities", reason: "Tension in the Middle East can affect oil supply and prices.", via: OIL },
  { from: "geopolitics/middle-east", to: "science/energy-security", reason: "The Gulf and the Strait of Hormuz carry a large share of world oil and LNG.", via: OIL },
  { from: "geopolitics/middle-east", to: "india/economy", reason: "India imports most of its crude oil, much of it from the Gulf.", via: [...OIL, "imports", "import bill"] },
  { from: "geopolitics/sanctions", to: "markets/banking", reason: "Sanctions restrict which banks and counterparties can move money.", via: ["sanction", "sanctions", "sanctioned", "compliance", "payments", "swift"] },
  { from: "geopolitics/sanctions", to: "markets/commodities", reason: "Sanctions on producers can tighten commodity supply.", via: [...OIL, "sanction", "sanctions"] },
  { from: "geopolitics/russia-ukraine", to: "markets/commodities", reason: "Russia and Ukraine are major exporters of gas, oil and grain.", via: ["russia", "russian", "ukraine", "ukrainian", "black sea", "kremlin"] },
  { from: "geopolitics/us-china", to: "technology/semiconductors", reason: "US–China export controls shape the chip supply chain.", via: ["china", "chinese", "export controls", "export control", "beijing"] },
  { from: "geopolitics/us-china", to: "economy/trade", reason: "The US and China are each other's largest trading partners in goods.", via: ["china", "chinese", "beijing"] },
  { from: "geopolitics/conflicts-security", to: "markets/precious-metals", reason: "Investors often buy gold when geopolitical risk rises.", via: ["gold", "safe haven", "safe-haven", "geopolitical"] },
  { from: "economy/central-banks", to: "markets/bonds", reason: "Interest-rate decisions move bond yields.", via: ["yield", "yields", "rate", "rates", "central bank", "federal reserve", "fed", "ecb", "rbi"] },
  { from: "economy/central-banks", to: "markets/forex", reason: "Rate decisions shift currency values.", via: ["rate", "rates", "central bank", "federal reserve", "fed", "ecb", "rbi", "dollar", "rupee"] },
  { from: "economy/central-banks", to: "markets/global-markets", reason: "The cost of money feeds into equity valuations.", via: ["rate", "rates", "central bank", "federal reserve", "fed", "ecb", "rbi"] },
  { from: "economy/interest-rates", to: "markets/bonds", reason: "Interest-rate decisions move bond yields.", via: ["yield", "yields", "rate", "rates"] },
  { from: "economy/inflation-employment", to: "economy/central-banks", reason: "Inflation and jobs data guide central-bank decisions.", via: ["inflation", "jobs", "employment", "prices", "wages"] },
  { from: "markets/commodities", to: "economy/inflation-employment", reason: "Energy prices feed into consumer inflation.", via: ["inflation", "prices", "fuel", "energy", "oil"] },
  { from: "markets/commodities", to: "india/economy", reason: "India imports most of its crude oil, so prices affect its import bill.", via: [...OIL, "imports", "import bill"] },
  { from: "economy/trade", to: "business/supply-chains", reason: "Tariffs and trade rules change where companies source and ship goods.", via: ["tariff", "tariffs", "supply chain", "supply chains", "reshoring", "sourcing"] },
  { from: "technology/artificial-intelligence", to: "technology/semiconductors", reason: "AI demand drives spending on chips and data centres.", via: ["ai", "artificial intelligence", "data center", "data centers", "data centre", "gpu", "gpus", "accelerator"] },
  { from: "technology/semiconductors", to: "markets/global-markets", reason: "Chipmakers are among the largest companies in equity indices.", via: ["chip", "chips", "chipmaker", "chipmakers", "semiconductor", "semiconductors", "nvidia", "tech stocks"] },
  { from: "technology/semiconductors", to: "geopolitics/us-china", reason: "Advanced chips are central to US–China export controls.", via: ["chip", "chips", "semiconductor", "semiconductors", "export controls", "nvidia"] },
];

/** Topics suggested on the Following page. Each maps to a node, country or topic that exists. */
export const SUGGESTED_FOLLOWS: { kind: "node" | "country" | "topic"; key: string; label: string }[] = [
  { kind: "node", key: "geopolitics/middle-east/iran", label: "US–Iran" },
  { kind: "node", key: "geopolitics/middle-east", label: "Middle East" },
  { kind: "node", key: "economy/central-banks/federal-reserve", label: "Federal Reserve" },
  { kind: "node", key: "economy/central-banks/rbi", label: "RBI" },
  { kind: "node", key: "markets/precious-metals", label: "Gold" },
  { kind: "node", key: "markets/commodities", label: "Oil" },
  { kind: "node", key: "technology/artificial-intelligence", label: "Artificial Intelligence" },
  { kind: "node", key: "technology/semiconductors", label: "Semiconductors" },
  { kind: "node", key: "india/economy", label: "India Economy" },
  { kind: "node", key: "markets/banking", label: "Global Banking" },
];
