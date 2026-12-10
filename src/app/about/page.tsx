import { BLUESKY_HANDLES, FEEDS, X_HANDLES } from "@/lib/config";

export const metadata = { title: "How it works — SignalDesk" };

export default function About() {
  const outlets = [...new Set(FEEDS.filter((f) => f.connector === "rss").map((f) => f.name))];
  return (
    <main className="mx-auto max-w-3xl px-4 pt-8 text-ink-2 leading-relaxed">
      <h1 className="font-serif text-4xl font-semibold tracking-tight text-ink">How SignalDesk works</h1>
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
      </ol>

      <h2 className="mt-10 font-semibold text-ink">Sources</h2>
      <p className="mt-2 text-sm">
        <b>Publishers:</b> {outlets.join(", ")}, plus Google News.
        <br />
        <b>X:</b> {[...X_HANDLES.geo, ...X_HANDLES.tech].map((h) => `@${h}`).join(", ")}
        <br />
        <b>Bluesky:</b> {BLUESKY_HANDLES.map((b) => b.name).join(", ")}
      </p>

      <h2 className="mt-10 font-semibold text-ink">Privacy</h2>
      <p className="mt-2 text-sm">
        No accounts and no third-party trackers. To measure usage, the site stores a random visitor ID in your browser
        and records page views, active reading time, and which stories and sources were opened. It does not store IP
        addresses.
      </p>
    </main>
  );
}
