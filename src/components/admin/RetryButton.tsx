"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Admin retry action (images or market data); shows the server's one-line result. */
export default function RetryButton({ target, label }: { target: "images" | "market"; label: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function run() {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fetch(`/api/admin/retry?target=${target}`, { method: "POST" });
      const j = (await r.json()) as { ok?: boolean; message?: string; error?: string };
      setMsg({ ok: r.ok && j.ok !== false, text: j.message ?? j.error ?? `HTTP ${r.status}` });
      router.refresh();
    } catch (e) {
      setMsg({ ok: false, text: String(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col items-end gap-1">
      <button onClick={run} disabled={busy} className="px-3 py-1.5 rounded-lg border border-line text-sm hover:border-ink-2 disabled:opacity-60">
        {busy ? "Working…" : label}
      </button>
      {msg && <p role="status" className={`text-xs max-w-sm text-right ${msg.ok ? "text-muted" : "text-bad"}`}>{msg.text}</p>}
    </div>
  );
}
