import type { Metadata, Viewport } from "next";
import { Inter, JetBrains_Mono, Newsreader } from "next/font/google";
import Tracker from "@/components/Tracker";
import "./globals.css";

// Root layout: document, fonts, theme and analytics only. The two experiences have their own
// layouts: the introduction at "/" (src/app/page.tsx) and the news application, whose shell
// (header, sidebar, market ticker, footer) lives in src/app/(app)/layout.tsx.

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const newsreader = Newsreader({ variable: "--font-newsreader", subsets: ["latin"], style: ["normal", "italic"] });
const mono = JetBrains_Mono({ variable: "--font-mono-face", subsets: ["latin"], weight: ["400", "500"] });

export const metadata: Metadata = {
  title: "SignalDesk — The world, in context.",
  description:
    "Global developments, financial intelligence, deeper understanding. SignalDesk merges reporting from wire services, publishers and social feeds into one cited briefing per story, refreshed every 15 minutes.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f3ec" },
    { media: "(prefers-color-scheme: dark)", color: "#0e131b" },
  ],
};

// Applies the saved theme before first paint (see Next.js guide "Preventing flash before hydration").
// "system" follows the OS setting. "?theme=dark|light" also works (handy for sharing and screenshots) and is remembered.
// The sidebar's rail/full choice is applied the same way (html[data-sidebar]).
const THEME_SCRIPT = `(function(){try{var d=document.documentElement,q=new URLSearchParams(location.search).get("theme");if(q==="dark"||q==="light")localStorage.setItem("theme",q);var t=localStorage.getItem("theme");if(t==="system")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";if(t==="dark"||t==="light")d.setAttribute("data-theme",t);if(localStorage.getItem("sd_sidebar")==="rail")d.setAttribute("data-sidebar","rail")}catch(e){}})()`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning className={`${inter.variable} ${newsreader.variable} ${mono.variable} antialiased`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-card focus:px-3 focus:py-2 focus:text-ink">
          Skip to content
        </a>
        {children}
        <Tracker />
      </body>
    </html>
  );
}
