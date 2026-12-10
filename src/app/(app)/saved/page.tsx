import Link from "next/link";
import Breadcrumbs from "@/components/nav/Breadcrumbs";
import StoryRefList from "@/components/personal/StoryRefList";

export const metadata = { title: "Saved stories — SignalDesk" };

export default function SavedPage() {
  return (
    <main className="mx-auto max-w-[820px] px-4 pt-5 pb-10">
      <Breadcrumbs items={[{ label: "Saved stories" }]} />
      <header className="pt-4">
        <h1 className="font-serif text-[34px] sm:text-[40px] font-bold tracking-[-0.015em] leading-[1.05]">Saved stories</h1>
        <p className="mt-2 text-[15px] text-ink-2">
          Stories you bookmarked. They are stored in this browser only, with no account needed.{" "}
          <Link href="/recent" className="text-accent-ink hover:underline underline-offset-2">Recently viewed</Link> ·{" "}
          <Link href="/preferences" className="text-accent-ink hover:underline underline-offset-2">Preferences</Link>
        </p>
      </header>
      <StoryRefList kind="saved" />
    </main>
  );
}
