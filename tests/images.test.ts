import assert from "node:assert/strict";
import { test } from "node:test";
import { loaderFor } from "../src/lib/images/cdn";
import { imagesFromHtml, parseRobots, robotsAllows } from "../src/lib/images/extract";
import { sniffImage } from "../src/lib/images/probe";
import { upgradeBluesky } from "../src/lib/images/resolve";
import { backoffMinutes, judgeImage, nonPhotoReason } from "../src/lib/images/rules";
import { cleanImageUrl } from "../src/lib/sources/types";

test("image URLs: HTML entities are decoded (an undecoded &#038; turned the query into a fragment)", () => {
  assert.equal(
    cleanImageUrl("https://platform.theverge.com/x.jpeg?quality=90&#038;strip=all&#038;crop=0,0,100,100"),
    "https://platform.theverge.com/x.jpeg?quality=90&strip=all&crop=0,0,100,100",
  );
  assert.equal(cleanImageUrl("//cdn.example.com/a.jpg?a=1&amp;b=2"), "https://cdn.example.com/a.jpg?a=1&b=2");
  assert.equal(cleanImageUrl("javascript:alert(1)"), null);
});

test("sniff: real dimensions from file headers", () => {
  const png = new Uint8Array(32);
  png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  png.set([0, 0, 4, 0, 0, 0, 2, 0x40], 16); // 1024 x 576
  assert.deepEqual(sniffImage(png), { format: "png", width: 1024, height: 576 });
  // Minimal JPEG: SOI, APP0 (len 16), SOF0 with 675 x 1200.
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, ...new Array(14).fill(0), 0xff, 0xc0, 0, 17, 8, 0x02, 0xa3, 0x04, 0xb0, 3, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(sniffImage(jpg), { format: "jpeg", width: 1200, height: 675 });
  const html = new TextEncoder().encode("<!doctype html><html><head>");
  assert.equal(sniffImage(html).format, null);
  const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg' width='10'></svg>");
  assert.equal(sniffImage(svg).format, "svg");
});

test("rules: logos, trackers and site defaults are rejected; small or banner-shaped images too", () => {
  assert.match(nonPhotoReason("https://cdn.site.com/static/logo-square.png")!, /logo/);
  assert.match(nonPhotoReason("https://www.federalreserve.gov/images/social-media/social-default-image-opengraph.jpg")!, /default/);
  assert.match(nonPhotoReason("https://px.ads.example/pixel.gif?id=1")!, /pixel/);
  assert.equal(nonPhotoReason("https://www.al-monitor.com/sites/default/files/styles/social_media_share/public/photo.JPG"), null);
  assert.equal(nonPhotoReason("https://ichef.bbci.co.uk/ace/standard/976/cpsprodpb/x/live/photo.jpg"), null);
  assert.equal(judgeImage("jpeg", 1200, 675).good, true);
  assert.equal(judgeImage("webp", 640, 360).ok, true);
  assert.equal(judgeImage("webp", 640, 360).good, false);
  assert.equal(judgeImage("jpeg", 300, 200).ok, false);
  assert.equal(judgeImage("png", 2784, 150).ok, false);
  assert.equal(judgeImage("gif", 800, 600).ok, false);
  assert.equal(judgeImage("jpeg", null, null).ok, false);
  assert.deepEqual([1, 2, 3, 10].map(backoffMinutes), [15, 30, 60, 720]);
});

test("extraction: og, twitter, JSON-LD and image_src, in priority order, with alt text", () => {
  const html = `<head>
    <meta data-rh="true" property="og:image" content="https://cdn.example.com/a.jpg?w=1200&amp;h=630"/>
    <meta property="og:image:alt" content="Delegates at the summit"/>
    <meta name="twitter:image" content="/b.jpg"/>
    <script type="application/ld+json">{"@type":"NewsArticle","image":[{"@type":"ImageObject","url":"https://cdn.example.com/c.jpg","width":1600,"height":900}]}</script>
    <link rel="image_src" href="https://cdn.example.com/d.jpg"></head>`;
  const imgs = imagesFromHtml(html, "https://news.example.com/story/1");
  assert.deepEqual(imgs.map((i) => i.source), ["og", "twitter", "jsonld", "link"]);
  assert.equal(imgs[0].url, "https://cdn.example.com/a.jpg?w=1200&h=630");
  assert.equal(imgs[0].alt, "Delegates at the summit");
  assert.equal(imgs[1].url, "https://news.example.com/b.jpg");
  assert.equal(imgs[2].width, 1600);
});

test("robots.txt: longest match wins, wildcards and $ work, our own group overrides *", () => {
  const rules = parseRobots(`User-agent: *\nDisallow: /*?traffic_source=\nDisallow: /private/\nAllow: /private/ok$\n\nUser-agent: GPTBot\nDisallow: /`);
  assert.equal(robotsAllows(rules, "/news/2026/12/10/story?traffic_source=rss"), false);
  assert.equal(robotsAllows(rules, "/news/2026/12/10/story"), true);
  assert.equal(robotsAllows(rules, "/private/x"), false);
  assert.equal(robotsAllows(rules, "/private/ok"), true);
  const ours = parseRobots(`User-agent: *\nDisallow: /\n\nUser-agent: SignalDeskBot\nAllow: /`);
  assert.equal(robotsAllows(ours, "/a"), true);
});

test("CDN loaders request sized renditions from the image's own host; unknown hosts get none", () => {
  const bbc = loaderFor("https://ichef.bbci.co.uk/ace/standard/976/cpsprodpb/8ed5/live/e6.jpg")!;
  assert.equal(bbc({ src: "https://ichef.bbci.co.uk/ace/standard/976/cpsprodpb/8ed5/live/e6.jpg", width: 400 }), "https://ichef.bbci.co.uk/ace/standard/480/cpsprodpb/8ed5/live/e6.jpg.webp");
  const cnbc = "https://image.cnbcfm.com/api/v1/image/1.jpeg?v=1&w=1920&h=1080";
  assert.equal(loaderFor(cnbc)!({ src: cnbc, width: 640 }), "https://image.cnbcfm.com/api/v1/image/1.jpeg?v=1&w=640&h=360&ffmt=webp");
  const wired = "https://media.wired.com/photos/abc/master/pass/x.jpg";
  assert.equal(loaderFor(wired)!({ src: wired, width: 640 }), "https://media.wired.com/photos/abc/master/w_640,c_limit/x.jpg");
  const tw = "https://pbs.twimg.com/media/HZLEU.jpg";
  assert.equal(loaderFor(tw)!({ src: tw, width: 500 }), "https://pbs.twimg.com/media/HZLEU?format=webp&name=small");
  assert.equal(loaderFor("https://d32r1sh890xpii.cloudfront.net/news/1200x675/a.jpg"), null);
  assert.equal(upgradeBluesky("https://cdn.bsky.app/img/feed_thumbnail/plain/did:plc:x/bafk"), "https://cdn.bsky.app/img/feed_fullsize/plain/did:plc:x/bafk");
});

test("isPublicHttpUrl refuses internal and non-http addresses", async () => {
  const { isPublicHttpUrl } = await import("../src/lib/images/probe");
  for (const u of ["https://ichef.bbci.co.uk/a.jpg", "http://example.com/x.png", "https://1.2.3.4/a.jpg"]) assert.equal(isPublicHttpUrl(u), true, u);
  for (const u of ["http://localhost/a", "http://127.0.0.1/a", "http://169.254.169.254/latest", "http://10.0.0.5/x", "http://192.168.1.1/",
    "http://172.20.1.1/", "http://[::1]/", "file:///etc/passwd", "javascript:alert(1)", "http://intranet/", "http://db.internal/x", "https://u:p@example.com/"])
    assert.equal(isPublicHttpUrl(u), false, u);
});
