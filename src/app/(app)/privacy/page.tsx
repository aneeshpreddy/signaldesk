import Link from "next/link";

export const metadata = { title: "Privacy — SignalDesk" };

// Describes exactly what src/components/Tracker.tsx, src/app/api/track/route.ts and src/lib/personal.ts do. Keep in sync.

export default function Privacy() {
  return (
    <main className="mx-auto max-w-[720px] px-4 pt-8 md:pt-12 pb-4 text-ink-2 leading-relaxed">
      <p className="kicker text-accent-ink">Policy</p>
      <h1 className="mt-1 font-serif text-[36px] md:text-[40px] font-bold tracking-[-0.015em] leading-tight text-ink">Privacy</h1>
      <p className="mt-3 text-[17px]">
        SignalDesk has no accounts, no advertising and no third-party trackers. It measures how the site is used with its
        own small analytics, described in full below.
      </p>

      <h2 className="mt-9 font-semibold text-ink">What is stored in your browser</h2>
      <p className="mt-2 text-sm">
        Personal features work without an account. Their data stays in your browser&apos;s local storage and is never stored on
        our server:
      </p>
      <ul className="mt-2 text-sm list-disc pl-5 space-y-1.5">
        <li><b>Saved stories</b> (<code className="font-mono text-[13px]">sd_saved</code>): the id, headline and section of each story you bookmark.</li>
        <li><b>Recently viewed</b> (<code className="font-mono text-[13px]">sd_recent</code>): the last 30 stories you opened.</li>
        <li>
          <b>Follows</b> (<code className="font-mono text-[13px]">sd_follow</code>): desks, sections, countries and topics you follow. When you open
          Following or the home page, this list is sent with the request so the matching stories can be found; it is not logged or kept.
        </li>
        <li><b>Reading preferences</b> (<code className="font-mono text-[13px]">sd_prefs</code>): whether stories open as Quick Brief or Full Story.</li>
        <li><b>Recent searches</b> (<code className="font-mono text-[13px]">sd_search_history</code>): your last six searches, shown as suggestions.</li>
        <li><b>Display settings</b>: theme (<code className="font-mono text-[13px]">theme</code>), sidebar width (<code className="font-mono text-[13px]">sd_sidebar</code>), and per-story reading mode in session storage.</li>
        <li><b>A random visitor ID</b> (<code className="font-mono text-[13px]">sd_vid</code>), so repeat visits can be counted, and a session ID in session storage, replaced after 30 minutes of inactivity. Neither is linked to your name, email or any account.</li>
      </ul>
      <p className="mt-2 text-sm">
        SignalDesk does not infer interests from what you read: “For you” uses only what you chose to follow. No cookies are set.
        Remove everything at once with <Link href="/preferences#data-h" className="text-accent-ink underline underline-offset-2">Clear all SignalDesk data</Link> in
        Preferences, clear saved stories or history on their own pages, or clear your browser&apos;s site data.
      </p>

      <h2 className="mt-9 font-semibold text-ink">What is recorded on our server</h2>
      <ul className="mt-2 text-sm list-disc pl-5 space-y-1.5">
        <li>Pages viewed, time the page was visible, and how far you scrolled.</li>
        <li>Which stories, filters and sources you opened, and searches typed into the site search.</li>
        <li>The referring page, your device class (desktop, tablet or mobile, inferred from the browser) and your country as reported by our host, Vercel.</li>
      </ul>
      <p className="mt-2 text-sm">
        IP addresses are not stored. Automated clients (crawlers, link previews) are ignored. The data is used only to
        understand which coverage is read and to improve the site; it is not sold or shared.
      </p>

      <h2 className="mt-9 font-semibold text-ink">Third parties</h2>
      <p className="mt-2 text-sm">
        Pages are served by Vercel and data is kept in a Neon Postgres database. Story images load directly from the
        publishers that host them, so those publishers can see that the image was requested; images are requested without
        sending this site as the referrer. Links to original reporting take you to the publisher&apos;s own site and policies.
      </p>
      <p className="mt-2 text-sm">
        Market data is fetched by our server from the European Central Bank (via Frankfurter), FRED and Coinbase Exchange. Your browser
        never contacts those providers, and nothing about you is sent to them.
      </p>

      <p className="mt-9 text-sm">
        <Link href="/about" className="text-accent-ink underline underline-offset-2">How SignalDesk works</Link>
      </p>
    </main>
  );
}
