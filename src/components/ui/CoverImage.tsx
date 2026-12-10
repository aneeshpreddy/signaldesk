"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { loaderFor } from "@/lib/images/cdn";
import type { StoryImage } from "@/lib/queries";
import CategoryArt from "./CategoryArt";

// Story image in a fixed aspect-ratio box (space reserved, no layout shift).
//
// - next/image with a per-image loader that asks the image's own CDN for the needed width
//   (src/lib/images/cdn.ts). Publisher photos are never routed through Vercel's optimiser, which
//   would store copies of images SignalDesk doesn't own and exhaust the Hobby transformation quota;
//   hosts without a resizing service are shown at their original URL (`unoptimized`).
// - The lead image of a page preloads with high fetch priority; everything else lazy-loads.
// - A neutral skeleton shows until the photo has decoded; then it fades in.
// - If the browser can't load it, the desk artwork takes over and the server is asked to re-check
//   that story's image (the next pipeline run re-validates; nothing is deleted from the browser).

type Ratio = "3/2" | "16/9" | "4/3" | "1/1";

function report(id: number | undefined) {
  if (!id || typeof navigator === "undefined" || !navigator.sendBeacon) return;
  try {
    navigator.sendBeacon("/api/images/report", new Blob([JSON.stringify({ id })], { type: "application/json" }));
  } catch {
    /* best effort */
  }
}

export default function CoverImage({
  image,
  category,
  desk,
  seed,
  ratio = "16/9",
  priority = false,
  compact = false,
  alt = "",
  className = "",
  sizes = "100vw",
}: {
  image: StoryImage | null;
  category: string | null;
  /** Story's primary taxonomy node (its first segment picks the fallback artwork). */
  desk?: string | null;
  /** Story id: varies the fallback artwork and identifies the story in failure reports. */
  seed?: number;
  ratio?: Ratio;
  priority?: boolean;
  compact?: boolean;
  alt?: string;
  className?: string;
  sizes?: string;
}) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const ref = useRef<HTMLImageElement>(null);
  const show = image && !failed;
  const loader = show ? loaderFor(image.url) : null;
  const fail = () => {
    setFailed(true);
    if (image?.validated) report(seed);
  };
  // An image that finished (or failed) before hydration may not fire its event: check on mount.
  useEffect(() => {
    const el = ref.current;
    if (!el || !el.complete) return;
    if (el.naturalWidth > 0) setLoaded(true);
    else fail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <div className={`relative overflow-hidden bg-sunk ${className}`} style={{ aspectRatio: ratio }}>
      {show ? (
        <>
          {!loaded && <div aria-hidden className="img-skeleton absolute inset-0" />}
          <Image
            ref={ref}
            src={image.url}
            alt={alt || image.alt || ""}
            fill
            sizes={sizes}
            {...(loader ? { loader } : { unoptimized: true })}
            preload={priority}
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={() => setLoaded(true)}
            onError={fail}
            className={`object-cover transition-opacity duration-300 ${loaded ? "opacity-100" : "opacity-0"}`}
          />
          {image.illustrative && !compact && (
            <span className="absolute left-2 top-2 kicker bg-ink/80 text-paper px-1.5 py-0.5">Illustrative</span>
          )}
        </>
      ) : (
        <CategoryArt desk={desk} category={category} seed={seed} compact={compact} />
      )}
    </div>
  );
}
