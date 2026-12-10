import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { classify } from "../src/lib/classify";
import { COUNTRIES } from "../src/lib/countries";
import { ALL_NODES, ancestry, IMPLICATIONS, nodeById, SUGGESTED_FOLLOWS } from "../src/lib/taxonomy";
import { topicSlug } from "../src/lib/text";

describe("taxonomy config", () => {
  it("has seven desks with unique ids and resolvable parents", () => {
    assert.equal(ALL_NODES.filter((n) => !n.parent).length, 7);
    assert.equal(new Set(ALL_NODES.map((n) => n.id)).size, ALL_NODES.length);
    for (const n of ALL_NODES) if (n.parent) assert.ok(nodeById(n.parent), n.id);
    assert.deepEqual(ancestry("geopolitics/middle-east/iran").map((n) => n.slug), ["geopolitics", "middle-east", "iran"]);
  });
  it("implications and suggested follows point at real nodes", () => {
    for (const e of IMPLICATIONS) assert.ok(nodeById(e.from) && nodeById(e.to) && e.via.length, `${e.from} -> ${e.to}`);
    for (const f of SUGGESTED_FOLLOWS) if (f.kind === "node") assert.ok(nodeById(f.key), f.key);
  });
  it("country slugs and codes are unique", () => {
    assert.equal(new Set(COUNTRIES.map((c) => c.code)).size, COUNTRIES.length);
    assert.equal(new Set(COUNTRIES.map((c) => c.slug)).size, COUNTRIES.length);
  });
});

describe("classify", () => {
  it("files US sanctions on Iranian oil under Iran, linked to sanctions and oil markets", () => {
    const c = classify({
      headline: "US imposes new sanctions on Iranian oil exports and shadow fleet tankers",
      summary: "The Treasury sanctioned companies shipping Iranian crude. Oil prices rose as traders weighed supply risks.",
      topics: ["Iran", "Sanctions", "Oil"],
      category: "US–Iran–Iraq",
      desk: "geo",
    });
    assert.equal(c.primary, "geopolitics/middle-east/iran");
    const ids = c.nodes.map((n) => n.id);
    assert.ok(ids.includes("geopolitics/sanctions"));
    assert.ok(ids.includes("markets/commodities"));
    assert.ok(c.countries.some((x) => x.code === "IR" && x.score >= 3));
    assert.equal(c.nodes.filter((n) => n.primary).length, 3); // geopolitics, middle-east, iran
  });
  it("leads with what the headline leads with", () => {
    const c = classify({ headline: "Gold slips as markets assess Federal Reserve outlook", topics: ["Gold", "Federal Reserve"], category: "Markets & Economy", desk: "geo" });
    assert.equal(c.primary, "markets/precious-metals");
    assert.ok(c.nodes.some((n) => n.id === "economy/central-banks/federal-reserve"));
  });
  it("gates the India desk on a South Asian country and ignores false friends", () => {
    const c = classify({ headline: "Cyclone forms over the Indian Ocean", summary: "Shipping was diverted.", desk: "geo" });
    assert.ok(!c.nodes.some((n) => n.id.startsWith("india")));
    assert.ok(!c.countries.some((x) => x.code === "IN"));
    const d = classify({ headline: "RBI holds repo rate as India inflation cools", topics: ["India", "RBI"], category: "Markets & Economy", desk: "geo" });
    assert.ok(d.nodes.some((n) => n.id === "india/rbi-banking") || d.primary.startsWith("economy/central-banks/rbi"));
  });
  it("treats case-sensitive terms correctly (US vs 'us')", () => {
    const c = classify({ headline: "Leaders tell us the talks will continue", desk: "geo" });
    assert.ok(!c.countries.some((x) => x.code === "US"));
    const d = classify({ headline: "US and China resume trade talks", topics: ["United States", "China"], desk: "geo" });
    assert.ok(d.nodes.some((n) => n.id === "geopolitics/us-china"));
  });
  it("falls back to the LLM desk when nothing matches", () => {
    assert.equal(classify({ headline: "Something happened", desk: "tech" }).primary, "technology");
  });
});

describe("topic slugs", () => {
  it("are URL-safe and stable", () => {
    assert.equal(topicSlug("Strait of Hormuz"), "strait-of-hormuz");
    assert.equal(topicSlug("Energy & Shipping"), "energy-and-shipping");
    assert.equal(topicSlug("  S&P 500 "), "s-and-p-500");
  });
});
