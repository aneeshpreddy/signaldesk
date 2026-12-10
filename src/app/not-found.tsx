import Link from "next/link";
import { LogoMark } from "@/components/brand/Logo";

export default function NotFound() {
  return (
    <main id="main" className="flex-1 grid place-items-center px-5 py-20 bg-paper text-center">
      <div>
        <LogoMark className="mx-auto h-14 w-14 text-ink" />
        <p className="mt-6 text-[11.5px] font-semibold uppercase tracking-[0.22em] text-accent-ink">Page not found</p>
        <h1 className="mt-2 font-serif text-[34px] sm:text-[44px] font-semibold tracking-[-0.02em]">Nothing at this address.</h1>
        <p className="mt-3 text-[15px] text-muted max-w-[46ch] mx-auto">
          The page may have moved, or a story may have been merged into another one.
        </p>
        <p className="mt-6 flex flex-wrap justify-center gap-3 text-[14px]">
          <Link href="/top-stories" className="h-10 px-5 inline-flex items-center rounded-full bg-ink text-paper font-medium">Top stories</Link>
          <Link href="/latest" className="h-10 px-5 inline-flex items-center rounded-full border border-line text-ink hover:border-ink-2">Latest</Link>
          <Link href="/" className="h-10 px-5 inline-flex items-center rounded-full border border-line text-ink hover:border-ink-2">Introduction</Link>
        </p>
      </div>
    </main>
  );
}
