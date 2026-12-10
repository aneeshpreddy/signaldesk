// npm test: dossier construction and briefing output validation (pure functions, no network/DB).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildDossier, publisherKey, selectForPrompt, targetWords, type DossierItem } from "../src/lib/briefing/dossier";
import {
  corpusNumbers, dropMetaTalk, dropUncited, dropUnverifiedFigures, sanitizeCites, trimWords, unquoteUnverified, wordCount,
} from "../src/lib/briefing/validate";

let id = 0;
const item = (p: Partial<DossierItem> & { title: string; at: string }): DossierItem => ({
  id: ++id,
  kind: p.kind ?? "press",
  source_name: p.source_name ?? "Reuters",
  title: p.title,
  snippet: p.snippet ?? null,
  published_at: p.at,
  url: p.url ?? `https://example.com/${id}`,
});

describe("publisherKey", () => {
  it("collapses handles, Bluesky mirrors and editions of one outlet", () => {
    assert.equal(publisherKey("Reuters"), publisherKey("@Reuters"));
    assert.equal(publisherKey("Reuters"), publisherKey("Reuters on Bluesky"));
    assert.equal(publisherKey("CNBC"), publisherKey("CNBC World"));
    assert.equal(publisherKey("BBC"), publisherKey("BBC Business"));
    assert.equal(publisherKey("ABC News - Breaking News, Latest News and Videos"), publisherKey("ABC"));
  });
  it("keeps different outlets apart", () => {
    assert.notEqual(publisherKey("Reuters"), publisherKey("Bloomberg"));
    assert.notEqual(publisherKey("Al Jazeera"), publisherKey("Axios"));
  });
});

describe("buildDossier", () => {
  it("orders chronologically and merges syndicated copies into one entry", () => {
    const d = buildDossier([
      item({ title: "Fed raises rates by 25 basis points, signals more hikes", source_name: "Yahoo Finance", at: "2026-12-10T10:05:00Z" }),
      item({ title: "Fed raises rates by 25 basis points, signals more hikes", source_name: "Associated Press", at: "2026-12-10T10:00:00Z" }),
      item({ title: "Trump attacks Fed chair after decision", source_name: "Politico", at: "2026-12-10T11:00:00Z" }),
    ]);
    assert.equal(d.entries.length, 2);
    assert.equal(d.entries[0].items[0].source_name, "Associated Press"); // earliest copy leads
    assert.deepEqual(d.entries[0].publishers, ["Associated Press", "Yahoo Finance"]);
    assert.equal(d.entries[1].n, 2);
    assert.equal(d.publisherCount, 3);
  });

  it("treats one outlet's web, X and Bluesky posts as one publisher", () => {
    const d = buildDossier([
      item({ title: "Nvidia cuts CEO pay to $1", source_name: "Reuters", at: "2026-12-10T01:00:00Z" }),
      item({ title: "Nvidia slashes Huang salary in filing", source_name: "@Reuters", kind: "x", at: "2026-12-10T01:05:00Z" }),
      item({ title: "Huang to be paid $1 a year", source_name: "Reuters on Bluesky", kind: "bluesky", at: "2026-12-10T01:10:00Z" }),
    ]);
    assert.equal(d.publisherCount, 1);
  });

  it("drops descriptions that only repeat the headline, keeps informative ones", () => {
    const d = buildDossier([
      item({ title: "Iran says tanker seized in Gulf", snippet: "Iran says tanker seized in Gulf", at: "2026-12-10T01:00:00Z" }),
      item({
        title: "Oil rises after Hormuz incident",
        snippet: "Brent crude rose 2% after Iranian forces seized a tanker near the Strait of Hormuz, traders said.",
        source_name: "Bloomberg",
        at: "2026-12-10T02:00:00Z",
      }),
    ]);
    assert.equal(d.entries[0].description, "");
    assert.match(d.entries[1].description, /Brent crude rose 2%/);
  });

  it("does not merge different reports that share a stock description", () => {
    const blurb = "Get the latest business, markets and economy news from around the world, updated every hour by our editors.";
    const d = buildDossier([
      item({ title: "Fed holds rates steady", snippet: blurb, source_name: "Outlet", at: "2026-12-10T01:00:00Z" }),
      item({ title: "Oil jumps on Hormuz tanker seizure", snippet: blurb, source_name: "Outlet", at: "2026-12-10T02:00:00Z" }),
    ]);
    assert.equal(d.entries.length, 2);
  });

  it("rates material and scales target length with it", () => {
    const thin = buildDossier([item({ title: "Short headline only", at: "2026-12-10T01:00:00Z" })]);
    assert.equal(thin.material, "thin");
    assert.ok(targetWords(thin).full[1] <= 200);
    const many = buildDossier(
      Array.from({ length: 20 }, (_, i) =>
        item({ title: `Distinct development number ${i} about topic ${i * 7} in region ${i * 3}`, snippet: `Report ${i}: ` + "details ".repeat(30) + i, source_name: `Outlet ${i}`, at: `2026-12-10T${String(i).padStart(2, "0")}:00:00Z` }),
      ),
    );
    assert.equal(many.material, "rich");
    assert.ok(targetWords(many).full[0] >= 400);
  });
});

describe("selectForPrompt", () => {
  it("keeps first and latest entries and the original numbering", () => {
    const d = buildDossier(
      Array.from({ length: 60 }, (_, i) =>
        item({ title: `Unique report ${i} on subject ${i * 13} with angle ${i * 31}`, source_name: `Outlet ${i}`, at: new Date(Date.UTC(2026, 11, 9, 0, i)).toISOString() }),
      ),
    );
    const s = selectForPrompt(d.entries, 36);
    assert.equal(s.length, 36);
    assert.equal(s[0].n, 1);
    assert.equal(s.at(-1)!.n, 60);
    assert.ok(s.every((e, i) => i === 0 || e.n > s[i - 1].n)); // still chronological
  });
});

describe("validators", () => {
  it("keeps citations to shown entries only", () => {
    const r = sanitizeCites("Fact one [1, 7]. Fact two [9]. Range [2-3].", new Set([1, 2, 3]));
    assert.equal(r.text, "Fact one [1]. Fact two. Range [2, 3].");
    assert.equal(r.invalid, 2);
  });

  it("removes quotation marks from wording not found in the sources", () => {
    const corpus = 'Nvidia said material fines are "reasonably possible" after the review.';
    const r = unquoteUnverified('Nvidia warned fines are "reasonably possible" and called it "a deeply regrettable episode".', corpus);
    assert.equal(r.text, 'Nvidia warned fines are "reasonably possible" and called it a deeply regrettable episode.');
    assert.equal(r.unquoted, 1);
  });

  it("drops sentences with figures absent from the sources, tolerating formatting", () => {
    const nums = corpusNumbers("Huang forfeited up to $189 million. Salary cut from $1.50 million to $1. Shares fell 3.2%.");
    const r = dropUnverifiedFigures(
      "Huang forfeited $189m in stock [3]. Shares fell 3.2% [4]. Analysts expect a $40 billion fine [5]. The salary fell from $1.5 million.",
      nums,
    );
    assert.equal(r.text, "Huang forfeited $189m in stock [3]. Shares fell 3.2% [4]. The salary fell from $1.5 million.");
    assert.equal(r.dropped, 1);
  });

  it("checks single-quoted quotes without touching apostrophes", () => {
    const corpus = "Megaspeed boss says man was 'never authorised' to act for the company";
    const r = unquoteUnverified("Megaspeed's boss said he was 'never authorised' and called it 'a total fabrication by rivals'.", corpus);
    assert.equal(r.text, "Megaspeed's boss said he was 'never authorised' and called it a total fabrication by rivals.");
    assert.equal(r.unquoted, 1);
  });

  it("drops uncited sentences unless a later citation covers them", () => {
    assert.equal(dropUncited("A happened. B followed [2]. C is generic filler.").text, "A happened. B followed [2].");
    assert.equal(dropUncited("Pure interpretation. More of it.").text, "");
  });

  it("removes sentences that mention the prompt machinery", () => {
    assert.equal(dropMetaTalk("The vote is due Friday [3]. The dossier contains no court dates.").text, "The vote is due Friday [3].");
    assert.equal(dropMetaTalk("Visa entries fell 12% [2]. Tourism slowed [3].").text, "Visa entries fell 12% [2]. Tourism slowed [3].");
  });

  it("trims to a word budget at a sentence boundary", () => {
    const t = trimWords("One two three. Four five six. Seven eight nine.", 7);
    assert.equal(t, "One two three. Four five six.");
    assert.equal(wordCount(t), 6);
  });
});
