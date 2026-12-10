import Link from "next/link";
import { BLUESKY_HANDLES, FEEDS, X_HANDLES } from "@/lib/config";
import { LABEL_RULES } from "@/lib/sections";

export const metadata = { title: "How it works — SignalDesk" };

export default function About() {
  const outlets = [...new Set(FEEDS.filter((f) => f.connector === "rss").map((f) => f.name))];
  return (
    <main className="mx-auto max-w-3xl px-4 pt-8 text-ink-2 leading-relaxed text-[16px]">
      <p className="kicker text-accent-ink">About</p>
      <h1 className="mt-1 font-serif text-[40px] font-bold tracking-[-0.015em] leading-tight text-ink">How SignalDesk works</h1>
      <p className="mt-4 text-lg">
        SignalDesk covers two beats: <b className="text-ink">Geopolitics &amp; Markets</b> (US–Iran–Iraq, sanctions, banks,
        energy and shipping) and <b className="text-ink">AI &amp; Tech</b>. It shows one card per real-world event,
        not one link per article.
      </p>

      <ol className="mt-8 space-y-6">
        <li>
          <h2 className="font-semibold text-ink">1. Pull, every 15 minutes</h2>
          <p>
            A scheduler calls the ingestion job every 15 minutes. It reads {outlets.length} publisher RSS feeds, targeted
            Google News queries, {BLUESKY_HANDLES.length} newsroom accounts on Bluesky and{" "}
            {X_HANDLES.geo.length + X_HANDLES.tech.length} curated X accounts. X posts come from an incremental search
            that only asks for posts newer than the previous poll; reposts and replies are dropped.
          </p>
        </li>
        <li>
          <h2 className="font-semibold text-ink">2. Merge duplicate coverage</h2>
          <p>
            Each new report is embedded and compared with the stories already open from the last 36 hours. Very close
            matches are merged automatically. Borderline matches go to a language model that answers one question: is
            this the same event? This catches an X post and a wire story that phrase the same news very differently.
          </p>
        </li>
        <li>
          <h2 className="font-semibold text-ink">3. Triage and summarise</h2>
          <p>
            A model filters out off-topic items (sports, deals, lifestyle) and then writes one neutral brief per story
            from all of its sources: a headline, two sentences, key facts and one line on the financial or industry
            impact. Every card links back to each original X post and article.
          </p>
        </li>
        <li id="briefings" className="scroll-mt-16">
          <h2 className="font-semibold text-ink">4. Write the SignalDesk Brief</h2>
          <p>
            Each story&rsquo;s reports are put in time order, and copies of the same report carried by several outlets are
            grouped so they don&rsquo;t count as independent confirmation. A model then writes two versions: a Quick Brief of
            about 150 words and a Full Story covering background, how events unfolded, where things stand, the key players,
            why it matters and what comes next. Every factual sentence cites numbered sources you can open. Background the
            reports don&rsquo;t contain is labelled as context. Code checks the result: quotes that aren&rsquo;t word for word in a
            source lose their quotation marks, and sentences with figures that appear in no source are removed. SignalDesk reads
            headlines and publisher descriptions, not full articles, so a story resting on one short report gets a short
            brief until more reporting arrives. When coverage grows, the brief is rewritten and shows what&rsquo;s new.
          </p>
        </li>
      </ol>

      <h2 id="sources" className="mt-10 font-semibold text-ink scroll-mt-16">Sources and attribution</h2>
      <p className="mt-2 text-sm">
        SignalDesk does not republish articles. Each story shows short excerpts (a headline and at most a few lines) and links
        every report to its original page, named by publisher. Briefings cite those reports by number, and the source list
        under each story shows who carried it first and who followed. Images stay on the publisher&apos;s servers and are credited.
      </p>
      <p className="mt-3 text-sm">
        <b>Publishers:</b> {outlets.join(", ")}, plus Google News.
        <br />
        <b>X:</b> {[...X_HANDLES.geo, ...X_HANDLES.tech].map((h) => `@${h}`).join(", ")}
        <br />
        <b>Bluesky:</b> {BLUESKY_HANDLES.map((b) => b.name).join(", ")}
      </p>

      <h2 id="labels" className="mt-10 font-semibold text-ink scroll-mt-16">What the labels mean</h2>
      <dl className="mt-2 text-sm space-y-2">
        <div><dt className="inline kicker text-breaking mr-2">Breaking</dt><dd className="inline">{LABEL_RULES.breaking}</dd></div>
        <div><dt className="inline kicker text-developing mr-2">Developing</dt><dd className="inline">{LABEL_RULES.developing}</dd></div>
        <div><dt className="inline kicker text-ink mr-2">Publishers</dt><dd className="inline">Distinct outlets covering the event. An outlet&rsquo;s website, X and Bluesky accounts count once, and syndicated copies are grouped, so a higher number means more independent reporting.</dd></div>
        <div><dt className="inline kicker text-ink mr-2">Trending</dt><dd className="inline">Topic tags carried by the most stories in the last 12 hours; an arrow means more stories than the 12 hours before.</dd></div>
      </dl>

      <h2 id="images" className="mt-10 font-semibold text-ink scroll-mt-16">Image policy</h2>
      <ol className="mt-2 text-sm list-decimal pl-5 space-y-1.5">
        <li><b>Publisher images first.</b> The image a source attached to its own report, in this order: the feed&apos;s media (media:content, media:thumbnail, enclosure), then the article&apos;s Open Graph, Twitter-card or structured-data image, then the link-card image on a newsroom&apos;s Bluesky post or a photo on an X post. It stays on the publisher&apos;s servers (we never copy or re-host it), is credited to that publisher and links to the report.</li>
        <li><b>Every image is checked before use.</b> SignalDesk confirms the file loads, is a real JPEG/PNG/WebP/AVIF, and is at least 400 px wide in a normal photo shape; logos, adverts, tracking pixels and a site&apos;s default share image (the same picture on many stories) are rejected. Article pages are read only where the site&apos;s robots.txt allows it. Failed checks are retried later with increasing gaps.</li>
        <li><b>Illustrative stock photos</b> (only when a Pexels or Unsplash key is configured): generic to the desk, always labelled “Illustrative”, credited to the photographer and the provider, and never used for conflict or security stories.</li>
        <li><b>Otherwise SignalDesk&apos;s own desk artwork,</b> an illustration rather than a photograph, so no image ever implies what an event looked like.</li>
      </ol>

      <h2 id="fx" className="mt-10 font-semibold text-ink scroll-mt-16">Market data</h2>
      <p className="mt-2 text-sm">
        Market figures come only from sources whose terms allow public display: ECB reference rates (currencies), U.S. EIA and
        Federal Reserve series via FRED (oil, natural gas, the 10-year Treasury yield), Coinbase Exchange (crypto) and gold-api.com
        (international gold and silver spot). Each value carries its source&apos;s own timestamp and a status (delayed, end of day,
        closed or stale); nothing is labelled live. Exchange indices and Indian bullion rates need a paid licence, so they are not shown
        until one is in place; we never show an estimate in their place. Details are on the <Link href="/markets/snapshot#sources" className="underline">Market Snapshot</Link>.
      </p>

      <h2 className="mt-10 font-semibold text-ink">Privacy</h2>
      <p className="mt-2 text-sm">
        No accounts and no third-party trackers. To measure usage, the site stores a random visitor ID in your browser
        and records page views, active reading time, and which stories and sources were opened. It does not store IP
        addresses. <Link href="/privacy" className="underline underline-offset-2">Full privacy policy</Link>
      </p>
    </main>
  );
}
