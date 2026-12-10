import { db } from "../db";
import { INSTRUMENTS, PROVIDERS, type ProviderId } from "./instruments";
import { getMarketSnapshot, providerConfigured, providerMissing, type MarketStatus } from "./service";

export interface ProviderHealth {
  id: ProviderId;
  name: string;
  configured: boolean;
  /** Names of missing environment variables (never values). */
  missing: string[];
  instruments: number;
  lastAttempt: string | null;
  lastSuccess: string | null;
  lastStatus: string | null;
  lastError: string | null;
  lastMs: number | null;
  failures: number;
  nextTry: string | null;
  rateLimited: number;
  callsToday: number;
  refreshMinutes: number;
}

export interface MarketHealth {
  providers: ProviderHealth[];
  instruments: { id: string; name: string; status: MarketStatus; provider: string | null; asOf: string | null; retrievedAt: string | null; ageMinutes: number | null; note: string }[];
  byStatus: Partial<Record<MarketStatus, number>>;
}

export async function getMarketHealth(): Promise<MarketHealth> {
  const [rows, snap] = await Promise.all([
    db()`select *, (calls_day = current_date) as calls_is_today from market_providers` as Promise<Record<string, unknown>[]>,
    getMarketSnapshot(),
  ]);
  const by = new Map(rows.map((r) => [String(r.provider), r]));
  const iso = (v: unknown) => (v ? new Date(v as string).toISOString() : null);
  const providers = (Object.keys(PROVIDERS) as ProviderId[]).map((id): ProviderHealth => {
    const r = by.get(id);
    return {
      id,
      name: PROVIDERS[id].name,
      configured: providerConfigured(id),
      missing: providerMissing(id),
      instruments: INSTRUMENTS.filter((i) => i.provider === id).length,
      lastAttempt: iso(r?.last_attempt_at),
      lastSuccess: iso(r?.last_success_at),
      lastStatus: (r?.last_status as string) ?? null,
      lastError: (r?.last_error as string) ?? null,
      lastMs: r?.last_ms == null ? null : Number(r.last_ms),
      failures: Number(r?.consecutive_failures ?? 0),
      nextTry: iso(r?.next_try_at),
      rateLimited: Number(r?.rate_limited ?? 0),
      callsToday: r?.calls_is_today ? Number(r.calls_today) : 0,
      refreshMinutes: Math.round(PROVIDERS[id].refreshMs / 60_000),
    };
  });
  const byStatus: Partial<Record<MarketStatus, number>> = {};
  for (const q of snap.quotes) byStatus[q.status] = (byStatus[q.status] ?? 0) + 1;
  return {
    providers,
    byStatus,
    instruments: snap.quotes.map((q) => ({
      id: q.id,
      name: q.name,
      status: q.status,
      provider: q.provider?.name ?? null,
      asOf: q.asOf,
      retrievedAt: q.retrievedAt,
      ageMinutes: q.asOf ? Math.round((Date.now() - new Date(q.asOf).getTime()) / 60_000) : null,
      note: q.statusNote,
    })),
  };
}
