import Link from "next/link";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import StoryRefList from "@/components/personal/StoryRefList";

export const metadata = { title: "Recently viewed — SignalDesk" };

export default function RecentPage() {
  return (
    <main className="mx-auto max-w-[820px] px-4 pt-5 pb-10">
      <Breadcrumbs items={[{ label: "Recently viewed" }]} />
      <header className="pt-4">
        <h1 className="font-serif text-[34px] sm:text-[40px] font-bold tracking-[-0.015em] leading-[1.05]">Recently viewed</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          The last 30 stories you opened, newest first. Kept in this browser only; clear it at any time.{" "}
          <Link href="/saved" className="text-accent-ink hover:underline underline-offset-2">Saved stories</Link> ·{" "}
          <Link href="/preferences" className="text-accent-ink hover:underline underline-offset-2">Preferences</Link>
        </p>
      </header>
      <StoryRefList kind="recent" />
    </main>
  );
}
