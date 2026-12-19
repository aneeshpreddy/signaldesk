import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { xSearchPage, xSearchSource } from "../src/lib/sources/x";

describe("X desk search", () => {
  it("keeps syndication available and isolates the legacy key", () => {
    assert.equal(xSearchSource({}), null);
    assert.deepEqual(xSearchSource({ BLIPBIRD_API_KEY: " ", TWITTERAPI_IO_KEY: "old" }),
      { provider: "twitterapi.io", key: "old" });
  });

  it("preserves the group and cursor on the selected host", async (t) => {
    const source = xSearchSource({ BLIPBIRD_API_KEY: " test ", TWITTERAPI_IO_KEY: "old" });
    assert.ok(source);
    const query = "(from:a OR from:b) since_time:123 -filter:replies";
    t.mock.method(globalThis, "fetch", async (input: string, init: RequestInit) => {
      const url = new URL(input);
      assert.equal(url.origin, "https://api.blipbird.com");
      assert.equal(url.searchParams.get("cursor"), "p+1");
      assert.equal(url.searchParams.get("query"), query);
      assert.equal(new Headers(init.headers).get("X-API-Key"), "test");
      assert.equal(init.redirect, "error");
      return Response.json({ tweets: [], has_next_page: false });
    });
    assert.deepEqual((await xSearchPage(source, query, "p+1")).tweets, []);
  });

  it("rejects failed reads before the desk checkpoint can advance", async (t) => {
    const source = xSearchSource({ BLIPBIRD_API_KEY: "fake" });
    assert.ok(source);
    const replies = [
      Response.json({ status: "error", tweets: [] }),
      Response.json({ tweets: [], has_next_page: true, next_cursor: "same" }),
      new Response(null, { status: 429 }),
    ];
    t.mock.method(globalThis, "fetch", async () => replies.shift());
    await assert.rejects(xSearchPage(source, "q", ""), /response/);
    await assert.rejects(xSearchPage(source, "q", "same"), /cursor/);
    await assert.rejects(xSearchPage(source, "q", ""), /429/);
  });
});
