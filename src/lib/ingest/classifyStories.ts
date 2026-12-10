import { classify, TAXONOMY_VERSION, type Classification } from "../classify";
import { db } from "../db";
import { ALL_NODES } from "../taxonomy";

// Writes taxonomy links for stories that are new, re-summarised, or classified under an older
// taxonomy version. Pure-TS classification, so this costs one read and three writes per batch.

/** Upsert the taxonomy table from src/lib/taxonomy.ts (idempotent). */
export async function syncTaxonomy(): Promise<number> {
  const siblings = new Map<string | null, number>();
  const rows = ALL_NODES.map((n) => {
    const pos = siblings.get(n.parent) ?? 0;
    siblings.set(n.parent, pos + 1);
    return {
      id: n.id, parent_id: n.parent, slug: n.slug, label: n.label, short_label: n.short ?? null,
      description: n.description, depth: n.id.split("/").length - 1, position: pos,
    };
  });
  await db().query(
    `insert into taxonomy (id, parent_id, slug, label, short_label, description, depth, position)
     select id, parent_id, slug, label, short_label, description, depth, position
     from jsonb_to_recordset($1::jsonb) as r(id text, parent_id text, slug text, label text, short_label text,
       description text, depth int, position int)
     order by depth
     on conflict (id) do update set parent_id = excluded.parent_id, slug = excluded.slug, label = excluded.label,
       short_label = excluded.short_label, description = excluded.description, depth = excluded.depth,
       position = excluded.position`,
    [JSON.stringify(rows)],
  );
  return rows.length;
}

interface Row {
  id: string;
  desk: "geo" | "tech";
  headline: string | null;
  fallback_title: string | null;
  summary: string | null;
  fallback_snippet: string | null;
  impact: string | null;
  bullets: string[] | null;
  topics: string[] | null;
  category: string | null;
}

export async function classifyPending(errors: string[], { limit = 400, all = false } = {}): Promise<number> {
  const sql = db();
  try {
    const rows = (await sql.query(
      `select c.id, c.desk, c.headline, c.summary, c.impact, c.bullets, c.topics, c.category,
         (select title from items where cluster_id = c.id order by published_at limit 1) as fallback_title,
         (select snippet from items where cluster_id = c.id order by published_at limit 1) as fallback_snippet
       from clusters c
       where c.relevant and c.triaged and c.merged_into is null
         ${all ? "" : `and (c.classified_at is null or c.taxonomy_version is distinct from $2
              or c.classified_at < greatest(c.summarized_at, c.updated_at))`}
       order by c.last_item_at desc limit $1`,
      all ? [limit] : [limit, TAXONOMY_VERSION],
    )) as Row[];
    if (!rows.length) return 0;
    const results = rows.map((r) => ({
      id: Number(r.id),
      c: classify({
        headline: r.headline || r.fallback_title || "",
        summary: r.summary ?? r.fallback_snippet,
        impact: r.impact,
        bullets: r.bullets ?? [],
        topics: r.topics ?? [],
        category: r.category,
        desk: r.desk,
      }),
    }));
    await writeClassifications(results);
    return results.length;
  } catch (e) {
    errors.push(`[classify] ${(e as Error).message}`);
    return 0;
  }
}

export async function writeClassifications(results: { id: number; c: Classification }[]) {
  const sql = db();
  const ids = results.map((r) => r.id);
  const cats = results.flatMap((r) => r.c.nodes.map((n) => ({ cluster_id: r.id, node_id: n.id, is_primary: n.primary, score: n.score })));
  const ctry = results.flatMap((r) => r.c.countries.map((c) => ({ cluster_id: r.id, country: c.code, score: c.score })));
  const prim = results.map((r) => ({ id: r.id, node: r.c.primary }));
  await sql.transaction([
    sql.query(`delete from story_categories where cluster_id = any($1::bigint[])`, [ids]),
    sql.query(`delete from story_countries where cluster_id = any($1::bigint[])`, [ids]),
    sql.query(
      `insert into story_categories (cluster_id, node_id, is_primary, score)
       select cluster_id, node_id, is_primary, score from jsonb_to_recordset($1::jsonb)
         as r(cluster_id bigint, node_id text, is_primary boolean, score real)`,
      [JSON.stringify(cats)],
    ),
    sql.query(
      `insert into story_countries (cluster_id, country, score)
       select cluster_id, country, score from jsonb_to_recordset($1::jsonb) as r(cluster_id bigint, country text, score real)`,
      [JSON.stringify(ctry)],
    ),
    sql.query(
      `update clusters c set primary_node = r.node, classified_at = now(), taxonomy_version = $2
       from jsonb_to_recordset($1::jsonb) as r(id bigint, node text) where c.id = r.id`,
      [JSON.stringify(prim), TAXONOMY_VERSION],
    ),
  ]);
}
