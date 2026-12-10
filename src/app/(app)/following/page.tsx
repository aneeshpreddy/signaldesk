import Breadcrumbs from "@/components/nav/Breadcrumbs";
import FollowingFeed from "@/components/FollowingFeed";
import { SUGGESTED_FOLLOWS } from "@/lib/taxonomy";

export const metadata = { title: "Following — SignalDesk" };

export default function Following() {
  return (
    <main className="mx-auto max-w-[1080px] px-4 pt-5">
      <Breadcrumbs items={[{ label: "Following" }]} />
      <header className="pt-4 pb-6">
        <p className="kicker text-accent-ink">Your SignalDesk</p>
        <h1 className="mt-1 font-serif text-[34px] sm:text-[44px] font-bold tracking-[-0.015em] leading-[1.04]">Following</h1>
        <p className="mt-2 text-[15px] text-ink-2 max-w-2xl">
          Follow desks, subcategories, countries or topics with the ☆ Follow button on their pages. Your list is kept only in
          this browser: no account, no cookie, nothing stored on our servers.
        </p>
      </header>
      <FollowingFeed suggested={SUGGESTED_FOLLOWS} />
    </main>
  );
}
