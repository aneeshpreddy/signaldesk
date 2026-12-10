// Shape of a stored editorial briefing (clusters.briefing). Pure types: safe for client components.

export const SECTION_KEYS = [
  "bigger_picture",
  "background",
  "developments",
  "now",
  "why_it_matters",
  "global_impact",
  "whats_next",
] as const;
export type SectionKey = (typeof SECTION_KEYS)[number];

export interface BriefingSection {
  key: SectionKey;
  heading: string;
  /** "reports": grounded in the numbered sources. "context": general background from the model. */
  basis: "reports" | "context";
  /** Why-it-matters / impact sections that include uncited interpretation are labelled as analysis. */
  analysis?: boolean;
  paragraphs: string[];
}

export interface KeyPlayer {
  name: string;
  role: string;
  position: string;
}

export type Material = "thin" | "moderate" | "rich";

export interface Briefing {
  v: 1;
  quick_brief: string;
  sections: BriefingSection[];
  key_players: KeyPlayer[];
  takeaways: string[];
  uncertainties: string[];
  /** Only on updates: what the newly arrived reports added. */
  new_developments: string[];
  /** Numbering behind the [n] citations: entry n = these item ids (syndicated copies grouped). */
  sources: { n: number; ids: number[] }[];
  /** Entries that arrived since the previous version. */
  new_sources: number[];
  report_count: number;
  entry_count: number;
  publisher_count: number;
  /** Entries actually shown to the model (large stories are sampled). */
  entries_used: number;
  material: Material;
  model: string;
  /** Why the primary model was not used, if it wasn't. */
  fallback_reason?: string;
  generated_at: string;
  words: { quick: number; full: number };
  checks: { invalid_cites: number; unquoted: number; dropped_sentences: number };
}

export const DEFAULT_HEADINGS: Record<SectionKey, string> = {
  bigger_picture: "The bigger picture",
  background: "Background and context",
  developments: "How it developed",
  now: "Where things stand",
  why_it_matters: "Why it matters",
  global_impact: "Global and institutional impact",
  whats_next: "What happens next",
};
