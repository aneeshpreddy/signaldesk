// Country gazetteer for the Country Explorer. A story is associated with a country only when the
// country (or an unambiguous stand-in: demonym, capital used as metonym, head of government) is
// named in its headline, summary or topic tags. Terms follow taxonomy.ts: whole-word,
// case-insensitive, "=" prefix for case-sensitive.

export interface Country {
  code: string; // ISO 3166-1 alpha-2
  slug: string;
  name: string;
  region: "Americas" | "Europe" | "Middle East" | "South Asia" | "East Asia & Pacific" | "Africa" | "Central Asia";
  terms: string[];
  /** Phrases blanked before matching (false friends). */
  exclude?: string[];
}

export const COUNTRIES: Country[] = [
  { code: "US", slug: "united-states", name: "United States", region: "Americas", terms: ["united states", "=US", "=U.S.", "=USA", "american", "americans", "washington", "white house", "pentagon", "trump administration", "donald trump", "president trump"], exclude: ["washington post", "washington state", "latin american", "south american", "north american"] },
  { code: "IN", slug: "india", name: "India", region: "South Asia", terms: ["india", "indian", "indians", "new delhi", "modi"], exclude: ["indian ocean", "native american indian"] },
  { code: "CN", slug: "china", name: "China", region: "East Asia & Pacific", terms: ["china", "chinese", "beijing", "xi jinping", "=PRC"], exclude: ["south china sea"] },
  { code: "IR", slug: "iran", name: "Iran", region: "Middle East", terms: ["iran", "iranian", "iranians", "tehran", "khamenei", "irgc", "pezeshkian", "araghchi"] },
  { code: "IQ", slug: "iraq", name: "Iraq", region: "Middle East", terms: ["iraq", "iraqi", "iraqis", "baghdad", "basra", "basrah", "erbil"] },
  { code: "IL", slug: "israel", name: "Israel", region: "Middle East", terms: ["israel", "israeli", "israelis", "netanyahu", "tel aviv", "knesset", "=IDF"] },
  { code: "PS", slug: "palestine", name: "Palestinian Territories", region: "Middle East", terms: ["palestinian", "palestinians", "palestine", "gaza", "west bank", "hamas"] },
  { code: "SA", slug: "saudi-arabia", name: "Saudi Arabia", region: "Middle East", terms: ["saudi arabia", "saudi", "saudis", "riyadh", "aramco", "mohammed bin salman"] },
  { code: "AE", slug: "uae", name: "United Arab Emirates", region: "Middle East", terms: ["=UAE", "united arab emirates", "emirati", "abu dhabi", "dubai"] },
  { code: "QA", slug: "qatar", name: "Qatar", region: "Middle East", terms: ["qatar", "qatari", "doha"] },
  { code: "KW", slug: "kuwait", name: "Kuwait", region: "Middle East", terms: ["kuwait", "kuwaiti"] },
  { code: "OM", slug: "oman", name: "Oman", region: "Middle East", terms: ["oman", "omani", "muscat"] },
  { code: "BH", slug: "bahrain", name: "Bahrain", region: "Middle East", terms: ["bahrain", "bahraini"] },
  { code: "YE", slug: "yemen", name: "Yemen", region: "Middle East", terms: ["yemen", "yemeni", "houthi", "houthis", "sanaa"] },
  { code: "SY", slug: "syria", name: "Syria", region: "Middle East", terms: ["syria", "syrian", "damascus"] },
  { code: "LB", slug: "lebanon", name: "Lebanon", region: "Middle East", terms: ["lebanon", "lebanese", "beirut", "hezbollah"] },
  { code: "TR", slug: "turkey", name: "Turkey", region: "Middle East", terms: ["=Turkey", "turkish", "türkiye", "turkiye", "ankara", "erdogan", "erdoğan"] },
  { code: "EG", slug: "egypt", name: "Egypt", region: "Africa", terms: ["egypt", "egyptian", "cairo"] },
  { code: "RU", slug: "russia", name: "Russia", region: "Europe", terms: ["russia", "russian", "russians", "moscow", "kremlin", "putin"] },
  { code: "UA", slug: "ukraine", name: "Ukraine", region: "Europe", terms: ["ukraine", "ukrainian", "ukrainians", "kyiv", "zelensky", "zelenskyy"] },
  { code: "GB", slug: "united-kingdom", name: "United Kingdom", region: "Europe", terms: ["united kingdom", "britain", "british", "=UK", "downing street", "starmer", "bank of england"] },
  { code: "DE", slug: "germany", name: "Germany", region: "Europe", terms: ["germany", "german", "berlin", "merz", "bundesbank"] },
  { code: "FR", slug: "france", name: "France", region: "Europe", terms: ["france", "french", "macron", "élysée", "elysee"] },
  { code: "IT", slug: "italy", name: "Italy", region: "Europe", terms: ["italy", "italian", "meloni"] },
  { code: "ES", slug: "spain", name: "Spain", region: "Europe", terms: ["spain", "spanish", "madrid"] },
  { code: "NL", slug: "netherlands", name: "Netherlands", region: "Europe", terms: ["netherlands", "dutch", "amsterdam", "the hague"] },
  { code: "BE", slug: "belgium", name: "Belgium", region: "Europe", terms: ["belgium", "belgian"] },
  { code: "PL", slug: "poland", name: "Poland", region: "Europe", terms: ["poland", "polish", "warsaw"] },
  { code: "CH", slug: "switzerland", name: "Switzerland", region: "Europe", terms: ["switzerland", "swiss", "geneva", "zurich"] },
  { code: "NO", slug: "norway", name: "Norway", region: "Europe", terms: ["norway", "norwegian", "oslo"] },
  { code: "SE", slug: "sweden", name: "Sweden", region: "Europe", terms: ["sweden", "swedish", "stockholm"] },
  { code: "RO", slug: "romania", name: "Romania", region: "Europe", terms: ["romania", "romanian", "bucharest"] },
  { code: "JP", slug: "japan", name: "Japan", region: "East Asia & Pacific", terms: ["japan", "japanese", "tokyo", "bank of japan"] },
  { code: "KR", slug: "south-korea", name: "South Korea", region: "East Asia & Pacific", terms: ["south korea", "south korean", "seoul"] },
  { code: "KP", slug: "north-korea", name: "North Korea", region: "East Asia & Pacific", terms: ["north korea", "north korean", "pyongyang", "kim jong un"] },
  { code: "TW", slug: "taiwan", name: "Taiwan", region: "East Asia & Pacific", terms: ["taiwan", "taiwanese", "taipei"] },
  { code: "HK", slug: "hong-kong", name: "Hong Kong", region: "East Asia & Pacific", terms: ["hong kong"] },
  { code: "SG", slug: "singapore", name: "Singapore", region: "East Asia & Pacific", terms: ["singapore", "singaporean"] },
  { code: "ID", slug: "indonesia", name: "Indonesia", region: "East Asia & Pacific", terms: ["indonesia", "indonesian", "jakarta"] },
  { code: "MY", slug: "malaysia", name: "Malaysia", region: "East Asia & Pacific", terms: ["malaysia", "malaysian", "kuala lumpur"] },
  { code: "VN", slug: "vietnam", name: "Vietnam", region: "East Asia & Pacific", terms: ["vietnam", "vietnamese", "hanoi"] },
  { code: "PH", slug: "philippines", name: "Philippines", region: "East Asia & Pacific", terms: ["philippines", "philippine", "filipino", "manila"] },
  { code: "AU", slug: "australia", name: "Australia", region: "East Asia & Pacific", terms: ["australia", "australian", "canberra"] },
  { code: "PK", slug: "pakistan", name: "Pakistan", region: "South Asia", terms: ["pakistan", "pakistani", "islamabad"] },
  { code: "BD", slug: "bangladesh", name: "Bangladesh", region: "South Asia", terms: ["bangladesh", "bangladeshi", "dhaka"] },
  { code: "LK", slug: "sri-lanka", name: "Sri Lanka", region: "South Asia", terms: ["sri lanka", "sri lankan", "colombo"] },
  { code: "NP", slug: "nepal", name: "Nepal", region: "South Asia", terms: ["nepal", "nepali", "nepalese", "kathmandu"] },
  { code: "BT", slug: "bhutan", name: "Bhutan", region: "South Asia", terms: ["bhutan", "bhutanese"] },
  { code: "MV", slug: "maldives", name: "Maldives", region: "South Asia", terms: ["maldives", "maldivian"] },
  { code: "AF", slug: "afghanistan", name: "Afghanistan", region: "South Asia", terms: ["afghanistan", "afghan", "kabul", "taliban"] },
  { code: "CA", slug: "canada", name: "Canada", region: "Americas", terms: ["canada", "canadian", "ottawa", "carney"] },
  { code: "MX", slug: "mexico", name: "Mexico", region: "Americas", terms: ["mexico", "mexican", "sheinbaum"], exclude: ["new mexico", "gulf of mexico"] },
  { code: "BR", slug: "brazil", name: "Brazil", region: "Americas", terms: ["brazil", "brazilian", "brasilia", "lula"] },
  { code: "AR", slug: "argentina", name: "Argentina", region: "Americas", terms: ["argentina", "argentine", "buenos aires", "milei"] },
  { code: "VE", slug: "venezuela", name: "Venezuela", region: "Americas", terms: ["venezuela", "venezuelan", "caracas", "maduro"] },
  { code: "ZA", slug: "south-africa", name: "South Africa", region: "Africa", terms: ["south africa", "south african", "pretoria", "johannesburg"] },
  { code: "NG", slug: "nigeria", name: "Nigeria", region: "Africa", terms: ["nigeria", "nigerian", "abuja", "lagos"] },
  { code: "SD", slug: "sudan", name: "Sudan", region: "Africa", terms: ["sudan", "sudanese", "khartoum"], exclude: ["south sudan"] },
  { code: "AZ", slug: "azerbaijan", name: "Azerbaijan", region: "Central Asia", terms: ["azerbaijan", "azerbaijani", "baku", "aliyev"] },
  { code: "KZ", slug: "kazakhstan", name: "Kazakhstan", region: "Central Asia", terms: ["kazakhstan", "kazakh", "astana"] },
];

/** Countries featured first on the explorer index (in this order). */
export const FEATURED_COUNTRIES = ["US", "IN", "IR", "IQ", "IL", "CN", "RU", "GB", "DE", "JP", "SA", "AE"];

const BY_CODE = new Map(COUNTRIES.map((c) => [c.code, c]));
const BY_SLUG = new Map(COUNTRIES.map((c) => [c.slug, c]));
export const countryByCode = (code: string) => BY_CODE.get(code);
export const countryBySlug = (slug: string) => BY_SLUG.get(slug);
export const countryHref = (c: Country) => `/countries/${c.slug}`;

/** Flag emoji from regional-indicator symbols. Rendered with an accessible name by callers. */
export function flag(code: string): string {
  if (code === "PS") return "🇵🇸";
  return [...code.toUpperCase()].map((ch) => String.fromCodePoint(0x1f1e6 + ch.charCodeAt(0) - 65)).join("");
}
