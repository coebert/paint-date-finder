import { randomUUID } from "node:crypto";
import { renameSync, rmSync, writeFileSync } from "node:fs";

type Catalogue = "teams" | "events" | "venues";
type CatalogueRow = Record<string, unknown>;

interface ReadOptions {
  endpoint: string;
  key: string;
  table: Catalogue;
  params: Record<string, string>;
  sortKey: "id" | "slug";
  fetcher?: typeof fetch;
}

/** A successful HTTP response alone does not prove that all rows were returned.
 * Request an exact total and traverse the range, including server-side row caps.
 * Never mistake a rejected/partial/invalid response for an empty catalogue. */
export async function fetchCompleteCatalogue({
  endpoint, key, table, params, sortKey, fetcher = fetch,
}: ReadOptions): Promise<CatalogueRow[]> {
  const rows: CatalogueRow[] = [];
  const keys = new Set<string>();
  let expectedTotal: number | undefined;
  do {
    const query = new URLSearchParams({
      ...params, order: `${sortKey}.asc`, limit: "500", offset: String(rows.length),
    });
    const response = await fetcher(`${endpoint}/rest/v1/${table}?${query}`, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Prefer: "count=exact" },
      signal: AbortSignal.timeout(20_000),
    });
    if (!response.ok) throw new Error(`sitemap: ${table} fetch failed (HTTP ${response.status})`);
    const range = response.headers.get("content-range") ?? "";
    const match = /^(?:(\d+)-(\d+)|\*)\/(\d+)$/.exec(range);
    if (!match) throw new Error(`sitemap: ${table} returned no exact row count`);
    const total = Number(match[3]);
    if (!Number.isSafeInteger(total) || total > 50_000 || (expectedTotal !== undefined && total !== expectedTotal)) {
      throw new Error(`sitemap: ${table} total is invalid or changed during pagination`);
    }
    expectedTotal = total;
    const page: unknown = await response.json();
    if (!Array.isArray(page)) throw new Error(`sitemap: ${table} returned a non-array response`);
    const validEmpty = total === 0 && rows.length === 0 && page.length === 0 && match[1] === undefined;
    const validRange = page.length > 0 && Number(match[1]) === rows.length &&
      Number(match[2]) === rows.length + page.length - 1 && rows.length + page.length <= total;
    if (!validEmpty && !validRange) throw new Error(`sitemap: ${table} response range is incomplete or inconsistent`);
    for (const row of page) {
      const value = row?.[sortKey];
      // Public IDs and slugs must be single safe path segments; reject rather than silently drop.
      if (typeof value !== "string" || !/^[a-zA-Z0-9_-]+$/.test(value) || keys.has(value)) {
        throw new Error(`sitemap: ${table} contains a duplicate or invalid ${sortKey}`);
      }
      keys.add(value);
      rows.push(row);
    }
  } while (rows.length < expectedTotal);
  return rows;
}

/** The old sitemap is still intact on any fetch or serialization failure. The
 * replacement is atomic on the same filesystem, so readers never see partial XML. */
export async function replaceSitemapAfterReads(path: string, buildXml: () => Promise<string>) {
  const xml = await buildXml();
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, xml, { flag: "wx" });
    renameSync(temp, path);
  } finally {
    rmSync(temp, { force: true });
  }
}
