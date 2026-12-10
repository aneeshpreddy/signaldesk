// Server-side image probe: fetch only the first bytes of an image and read its real format and
// pixel dimensions from the file header. Nothing is stored or re-served; this only decides whether
// a URL is a usable photograph.

export type ImageFormat = "jpeg" | "png" | "webp" | "avif" | "gif" | "svg" | "other";

export interface ProbeResult {
  ok: boolean;
  status: number;
  contentType: string;
  format: ImageFormat | null;
  width: number | null;
  height: number | null;
  ms: number;
  error?: string;
  /** Transient failures (timeouts, 5xx, 429) are worth retrying later; 404s and HTML pages are not. */
  transient?: boolean;
}

/**
 * Only fetch public web addresses. Image and page URLs come from third-party feeds, so refuse
 * loopback, private, link-local and internal hostnames (a cheap SSRF guard; DNS is not resolved,
 * and only image dimensions are ever kept from a response).
 */
export function isPublicHttpUrl(raw: string): boolean {
  let u: URL;
  try { u = new URL(raw); } catch { return false; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  const h = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!h.includes(".") || /(^|\.)(localhost|local|internal|lan|home|corp)$/.test(h)) return false;
  const v4 = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    if (a === 0 || a === 10 || a === 127 || a >= 224 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) return false;
  }
  if (h.includes(":") && (h === "::1" || h.startsWith("fc") || h.startsWith("fd") || h.startsWith("fe80") || h.startsWith("::ffff:"))) return false;
  return true;
}

export const PROBE_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36 SignalDeskBot/1.0 (+https://signaldesk-beryl-seven.vercel.app/about)";

const MAX_BYTES = 192 * 1024;

const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
const ascii = (b: Uint8Array, i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));

/** Detect format and dimensions from the first bytes of a file. Exported for tests. */
export function sniffImage(b: Uint8Array): { format: ImageFormat | null; width: number | null; height: number | null } {
  const none = { width: null, height: null };
  if (b.length < 12) return { format: null, ...none };
  // JPEG: walk the marker segments to the first SOFn frame header.
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7) || m === 0xff) { i += m === 0xff ? 1 : 2; continue; }
      const len = u16be(b, i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { format: "jpeg", height: u16be(b, i + 5), width: u16be(b, i + 7) };
      }
      i += 2 + len;
    }
    return { format: "jpeg", ...none };
  }
  if (b[0] === 0x89 && ascii(b, 1, 3) === "PNG" && b.length >= 24) {
    return { format: "png", width: u32be(b, 16), height: u32be(b, 20) };
  }
  if (ascii(b, 0, 3) === "GIF") return { format: "gif", width: u16le(b, 6), height: u16le(b, 8) };
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP" && b.length >= 30) {
    const chunk = ascii(b, 12, 4);
    if (chunk === "VP8 ") return { format: "webp", width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    if (chunk === "VP8L") {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { format: "webp", width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (chunk === "VP8X") return { format: "webp", width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
    return { format: "webp", ...none };
  }
  if (ascii(b, 4, 4) === "ftyp" && /avi[fs]|mif1|heic/.test(ascii(b, 8, 4))) {
    // AVIF/HEIF: the 'ispe' property box carries the image size.
    for (let i = 12; i + 20 < b.length; i++) {
      if (b[i] === 0x69 && ascii(b, i, 4) === "ispe") return { format: "avif", width: u32be(b, i + 8), height: u32be(b, i + 12) };
    }
    return { format: "avif", ...none };
  }
  const head = ascii(b, 0, Math.min(b.length, 256)).trimStart().toLowerCase();
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) return { format: "svg", ...none };
  return { format: head.startsWith("<") ? null : "other", ...none };
}

export async function probeImage(url: string, timeoutMs = 7000): Promise<ProbeResult> {
  const t0 = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  const fail = (status: number, contentType: string, error: string, transient = false): ProbeResult => ({
    ok: false, status, contentType, format: null, width: null, height: null, ms: Date.now() - t0, error, transient,
  });
  if (!isPublicHttpUrl(url)) {
    clearTimeout(timer);
    return fail(0, "", "not a public URL");
  }
  try {
    const r = await fetch(url, {
      signal: ac.signal,
      redirect: "follow",
      headers: {
        "User-Agent": PROBE_UA,
        // Ask for the formats a browser would accept, so we see what visitors get.
        Accept: "image/avif,image/webp,image/png,image/jpeg,image/*;q=0.8",
        Range: `bytes=0-${MAX_BYTES - 1}`,
      },
    });
    const ct = (r.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
    if (!r.ok) {
      r.body?.cancel().catch(() => {});
      return fail(r.status, ct, `HTTP ${r.status}`, r.status === 429 || r.status >= 500);
    }
    if (ct && !/^image\//.test(ct) && ct !== "application/octet-stream" && ct !== "binary/octet-stream") {
      r.body?.cancel().catch(() => {});
      return fail(r.status, ct, `not an image (${ct})`);
    }
    const reader = r.body?.getReader();
    if (!reader) return fail(r.status, ct, "empty body");
    const chunks: Uint8Array[] = [];
    let n = 0;
    while (n < MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      n += value.length;
      // Most headers are in the first few KB; stop early once we can read the size.
      if (n >= 32 * 1024) {
        const s = sniffImage(concat(chunks, n));
        if (s.width) break;
      }
    }
    reader.cancel().catch(() => {});
    const s = sniffImage(concat(chunks, n));
    if (!s.format) return fail(r.status, ct, "not an image file");
    return { ok: true, status: r.status, contentType: ct, ...s, ms: Date.now() - t0 };
  } catch (e) {
    const msg = (e as Error).name === "AbortError" ? "timeout" : (e as Error).message.slice(0, 80);
    return fail(0, "", msg, true);
  } finally {
    clearTimeout(timer);
  }
}

function concat(chunks: Uint8Array[], n: number) {
  const out = new Uint8Array(n);
  let o = 0;
  for (const c of chunks) { out.set(c.subarray(0, n - o), o); o += c.length; if (o >= n) break; }
  return out;
}
