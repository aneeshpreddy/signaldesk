"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export default function RunSyncButton() {
  const router = useRouter();
  const [state, setState] = useState<"idle" | "running" | "done" | "error">("idle");
  const [msg, setMsg] = useState("");

  async function run() {
    setState("running");
    setMsg("Fetching sources, clustering and summarising… (up to ~2 min)");
    try {
      const r = await fetch("/api/ingest", { method: "POST" });
      const j = await r.json();
      if (j.status === "skipped") {
        setState("done");
        setMsg("A sync is already running. Refresh in a minute.");
      } else {
        setState(r.ok ? "done" : "error");
        setMsg(`${j.status}: ${j.newItems} new reports → ${j.newClusters} new stories, ${j.merged} merged, ${j.summarized} summarised in ${Math.round(j.ms / 1000)}s`);
      }
      router.refresh();
    } catch (e) {
      setState("error");
      setMsg(String(e));
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        onClick={run}
        disabled={state === "running"}
        className="px-3 py-1.5 rounded-lg bg-ink text-paper text-sm disabled:opacity-60"
      >
        {state === "running" ? "Syncing…" : "Run sync now"}
      </button>
      {msg && <p className={`text-xs max-w-xs text-right ${state === "error" ? "text-bad" : "text-muted"}`}>{msg}</p>}
    </div>
  );
}
