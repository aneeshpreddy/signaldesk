import type { Metadata } from "next";
import { Inter, Newsreader } from "next/font/google";
import Link from "next/link";
import Tracker from "@/components/Tracker";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "SignalDesk — Geopolitics, Markets & AI, deduplicated",
  description:
    "A live news desk that pulls from X, Bluesky, wire services and publishers every 15 minutes, merges duplicate coverage and summarises each story with links to every source.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${newsreader.variable} antialiased`}>
      <body className="min-h-screen flex flex-col">
        <header className="border-b border-line bg-paper/90 backdrop-blur sticky top-0 z-20">
          <div className="mx-auto max-w-6xl px-4 h-14 flex items-center justify-between gap-4">
            <Link href="/" className="flex items-baseline gap-2" data-ev="nav" aria-label="SignalDesk home">
              <span className="font-serif text-xl sm:text-2xl font-semibold tracking-tight">SignalDesk</span>
              <span className="hidden sm:inline text-xs text-muted">signal, not scroll</span>
            </Link>
            <nav className="flex items-center gap-0.5 sm:gap-1 text-sm">
              <Link href="/?desk=geo" className="px-2.5 py-1.5 rounded-md hover:bg-line-2">Geopolitics</Link>
              <Link href="/?desk=tech" className="px-2.5 py-1.5 rounded-md hover:bg-line-2">AI &amp; Tech</Link>
              <Link href="/about" className="hidden sm:inline-block px-2.5 py-1.5 rounded-md hover:bg-line-2 text-muted">How it works</Link>
            </nav>
          </div>
        </header>
        <div className="flex-1">{children}</div>
        <footer className="border-t border-line mt-16">
          <div className="mx-auto max-w-6xl px-4 py-8 text-xs text-muted flex flex-col sm:flex-row gap-2 justify-between">
            <p>
              Summaries are machine-generated from the linked sources and can contain mistakes. Always check the
              original reporting.
            </p>
            <p>
              <Link href="/about" className="underline underline-offset-2">How SignalDesk works</Link>
            </p>
          </div>
        </footer>
        <Tracker />
      </body>
    </html>
  );
}
