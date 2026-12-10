import { BLUESKY_HANDLES } from "../config";
import { stripHtml, truncate } from "../text";
import { cleanImageUrl, fetchWithTimeout, type ConnectorResult } from "./types";

// Public AppView: unauthenticated reads, no key. We poll curated newsroom accounts.
const BASE = "https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed";

interface BskyFeedItem {
  reason?: unknown; // present for reposts
  post: {
    uri: string;
    indexedAt: string;
    author: { handle: string; displayName?: string };
    record: { text?: string; createdAt?: string };
    // app.bsky.embed.external#view carries the publisher's link-card image on Bluesky's CDN.
    embed?: {
      external?: { uri: string; title?: string; description?: string; thumb?: string };
      images?: { fullsize?: string; thumb?: string }[];
    };
  };
}

export async function fetchBluesky(): Promise<ConnectorResult> {
  const start = Date.now();
  const res: ConnectorResult = { items: [], ok: 0, failed: 0, errors: [], ms: 0 };
  await Promise.all(
    BLUESKY_HANDLES.map(async ({ handle, name, desk }) => {
      try {
        const r = await fetchWithTimeout(`${BASE}?actor=${handle}&limit=25&filter=posts_no_replies`);
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const data = (await r.json()) as { feed?: BskyFeedItem[] };
        for (const it of data.feed ?? []) {
          if (it.reason) continue; // skip reposts
          const p = it.post;
          const rkey = p.uri.split("/").pop();
          const postUrl = `https://bsky.app/profile/${p.author.handle}/post/${rkey}`;
          const ext = p.embed?.external;
          const postText = stripHtml(p.record.text ?? "");
          const title = stripHtml(ext?.title || "") || truncate(postText, 160);
          if (!title) continue;
          res.items.push({
            uid: `bsky:${p.uri}`,
            kind: "bluesky",
            connector: "bluesky",
            sourceName: `${name} on Bluesky`,
            url: postUrl,
            title,
            snippet: truncate([postText, stripHtml(ext?.description || "")].filter(Boolean).join(" — "), 600),
            publishedAt: new Date(p.record.createdAt || p.indexedAt),
            desk,
            imageUrl: cleanImageUrl(ext?.thumb ?? p.embed?.images?.[0]?.fullsize),
            imageKind: ext?.thumb ? "bluesky-card" : p.embed?.images?.[0]?.fullsize ? "bluesky-photo" : null,
            linkUrl: ext?.uri && /^https?:\/\//.test(ext.uri) ? ext.uri : null,
          });
        }
        res.ok++;
      } catch (e) {
        res.failed++;
        res.errors.push(`${handle}: ${(e as Error).message}`);
      }
    }),
  );
  res.ms = Date.now() - start;
  return res;
}
