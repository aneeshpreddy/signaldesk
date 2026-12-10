// Rules for deciding whether an image is a usable news photograph. Pure functions (unit-tested).

export const MIN_WIDTH = 400;
export const MIN_HEIGHT = 210;
/** A candidate at least this wide ends the search; smaller ones are kept only as a last resort. */
export const GOOD_WIDTH = 700;
/** The same URL on this many different stories is a site-wide default (logo card), not a story photo. */
export const GENERIC_REUSE = 3;

const NON_PHOTO_URL =
  /(logo|placeholder|default[-_]?(image|og|share|social|thumb|img)|(social|share|og|site)[-_]default|fallback[-_]?image|sprite|favicon|apple-touch|\/icons?\/|[-_/]icon[-_.]|avatar|gravatar|blank\.(gif|png|jpg)|spacer|pixel\.|1x1|tracking|beacon|doubleclick|\/ads?\/|adserver|banner[-_]ad|badge)/i;

/** Reason the URL itself marks the image as a logo / ad / tracker, or null. */
export function nonPhotoReason(url: string): string | null {
  let path = url;
  try { const u = new URL(url); path = u.hostname + u.pathname; } catch { return "invalid url"; }
  const m = path.match(NON_PHOTO_URL);
  if (m) return `looks like a ${/logo|favicon|icon|badge|sprite/i.test(m[0]) ? "logo or icon" : /ad|banner|doubleclick/i.test(m[0]) ? "advert" : /pixel|1x1|tracking|beacon|spacer|blank/i.test(m[0]) ? "tracking pixel" : "site default image"} (${m[0]})`;
  if (/\.svg(\?|$)/i.test(url)) return "vector graphic, not a photo";
  return null;
}

export type Judgement = { ok: boolean; good: boolean; reason?: string };

/** Judge measured dimensions and format. */
export function judgeImage(format: string | null, width: number | null, height: number | null): Judgement {
  if (!format || format === "other") return { ok: false, good: false, reason: "unrecognised file format" };
  if (format === "svg") return { ok: false, good: false, reason: "vector graphic, not a photo" };
  if (format === "gif") return { ok: false, good: false, reason: "GIF (usually an icon or animation)" };
  if (!width || !height) return { ok: false, good: false, reason: "could not read image size" };
  if (width < MIN_WIDTH || height < MIN_HEIGHT) return { ok: false, good: false, reason: `too small (${width}×${height})` };
  const ratio = width / height;
  if (ratio > 2.6) return { ok: false, good: false, reason: `banner shape (${width}×${height})` };
  if (ratio < 0.6) return { ok: false, good: false, reason: `tall strip (${width}×${height})` };
  return { ok: true, good: width >= GOOD_WIDTH };
}

/** Exponential backoff for transient failures: 15 min, 30, 60, 120 … capped at 12 h. */
export function backoffMinutes(attempts: number): number {
  return Math.min(15 * 2 ** Math.max(0, attempts - 1), 12 * 60);
}
export const MAX_ATTEMPTS = 5;
