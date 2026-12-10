import { db } from "./db";

export async function kvGet<T>(key: string): Promise<T | null> {
  const rows = await db()`select value from kv where key = ${key}`;
  return rows.length ? (rows[0].value as T) : null;
}

export async function kvSet(key: string, value: unknown) {
  await db()`
    insert into kv (key, value, updated_at) values (${key}, ${JSON.stringify(value)}::jsonb, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()`;
}
