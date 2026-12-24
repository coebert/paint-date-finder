// Runs before `vite dev` and `vite build` (predev/prebuild hooks); writes public/sitemap.xml.
// Discovers routes from src/App.tsx automatically, excludes /reset-password and /admin/*,
// and expands dynamic params by fetching from Supabase.

import { readFileSync } from "fs";
import { fetchCompleteCatalogue, replaceSitemapAfterReads } from "./sitemap-catalogue.ts";
import { resolve } from "path";

const BASE_URL = "https://findawalkon.com";
const SUPABASE_URL = "https://jsibyruejumcpldutyqg.supabase.co";
const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImpzaWJ5cnVlanVtY3BsZHV0eXFnIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njk4NzYxMjksImV4cCI6MjA4NTQ1MjEyOX0.H4HKzKQuWePZRG6mSCp3rN-vQdMq7PkD9U-28GIdheE";

interface SitemapEntry {
  path: string;
  lastmod?: string;
  changefreq?: "always" | "hourly" | "daily" | "weekly" | "monthly" | "yearly" | "never";
  priority?: string;
}

const EXCLUDED_PATHS = new Set(["/reset-password", "/submissions"]);

function isExcluded(path: string): boolean {
  if (EXCLUDED_PATHS.has(path)) return true;
  if (path === "*") return true;
  if (path.startsWith("/admin")) return true;
  return false;
}

// Discover static routes from src/App.tsx by matching <Route path="..." />
function discoverStaticRoutes(): string[] {
  const appTsx = readFileSync(resolve("src/App.tsx"), "utf-8");
  const paths: string[] = [];
  const regex = /<Route\s+path=["']([^"']+)["']/g;
  let match;
  while ((match = regex.exec(appTsx)) !== null) {
    const p = match[1];
    if (isExcluded(p)) continue;
    if (p.includes(":")) continue; // skip dynamic params (expanded separately)
    paths.push(p);
  }
  return [...new Set(paths)];
}

function lastmod(value: unknown): string | undefined {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}(?:T|$)/.test(value)
    ? value.slice(0, 10)
    : undefined;
}

const catalogue = { endpoint: SUPABASE_URL, key: SUPABASE_ANON_KEY };

async function fetchTeams(): Promise<SitemapEntry[]> {
  const rows = await fetchCompleteCatalogue({
    ...catalogue, table: "teams", params: { select: "id,updated_at" }, sortKey: "id",
  });
  return rows.map(t => ({
    path: `/teams/${t.id}`, lastmod: lastmod(t.updated_at),
    changefreq: "weekly", priority: "0.6",
  }));
}

async function fetchEvents(): Promise<SitemapEntry[]> {
  // Match the public event listing filter and use UK local calendar date, including today.
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const rows = await fetchCompleteCatalogue({
    ...catalogue, table: "events", sortKey: "id", params: {
      select: "id,updated_at,event_date",
      event_date: `gte.${today}`,
      verification_status: "neq.quarantined",
    },
  });
  return rows.map(e => ({
    path: `/events/${e.id}`, lastmod: lastmod(e.updated_at),
    changefreq: "weekly", priority: "0.7",
  }));
}

async function fetchVenues(): Promise<SitemapEntry[]> {
  const rows = await fetchCompleteCatalogue({
    ...catalogue, table: "venues", sortKey: "slug",
    params: { select: "slug,created_at", slug: "not.is.null" },
  });
  return rows.map(v => ({
    path: `/venues/${v.slug}`, lastmod: lastmod(v.created_at),
    changefreq: "weekly", priority: "0.6",
  }));
}

function generateSitemap(entries: SitemapEntry[]) {
  const urls = entries.map((e) =>
    [
      `  <url>`,
      `    <loc>${BASE_URL}${e.path}</loc>`,
      e.lastmod ? `    <lastmod>${e.lastmod}</lastmod>` : null,
      e.changefreq ? `    <changefreq>${e.changefreq}</changefreq>` : null,
      e.priority ? `    <priority>${e.priority}</priority>` : null,
      `  </url>`,
    ]
      .filter(Boolean)
      .join("\n"),
  );

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    ...urls,
    `</urlset>`,
  ].join("\n");
}

(async () => {
  const staticPaths = discoverStaticRoutes();
  const staticEntries: SitemapEntry[] = staticPaths.map((p) => {
    if (p === "/") return { path: p, changefreq: "daily", priority: "1.0" };
    if (p === "/paintball") return { path: p, changefreq: "weekly", priority: "0.9" };
    return { path: p, changefreq: "weekly", priority: "0.8" };
  });

  // Region landing pages — static list kept in sync with src/lib/regions.ts
  const regionSlugs = [
    "south-east", "south-west", "west-midlands", "east-midlands",
    "north-west", "north-east", "yorkshire", "scotland", "wales",
  ];
  const regionEntries: SitemapEntry[] = regionSlugs.map((s) => ({
    path: `/paintball/${s}`,
    changefreq: "weekly",
    priority: "0.85",
  }));

  // City landing pages — static list kept in sync with src/lib/cities.ts
  const citySlugs = [
    "london", "manchester", "birmingham", "glasgow", "bristol", "edinburgh",
    "liverpool", "newcastle", "sheffield", "leeds", "nottingham", "cardiff",
    "leicester", "coventry", "sunderland", "derby", "swansea", "york",
  ];
  const cityEntries: SitemapEntry[] = citySlugs.map((s) => ({
    path: `/paintball/city/${s}`,
    changefreq: "weekly",
    priority: "0.8",
  }));

  const output = resolve("public/sitemap.xml");
  let count = 0;
  await replaceSitemapAfterReads(output, async () => {
    const teams = await fetchTeams();
    const events = await fetchEvents();
    const venues = await fetchVenues();
    const entries = [...staticEntries, ...regionEntries, ...cityEntries, ...teams, ...events, ...venues];
    if (entries.length > 50_000) throw new Error("sitemap: too many entries for one sitemap");
    count = entries.length;
    console.log(`sitemap: confirmed public rows — teams ${teams.length}, events ${events.length}, venues ${venues.length}`);
    return generateSitemap(entries);
  });
  console.log(`sitemap.xml written (${count} entries)`);
})().catch(error => {
  console.error("Sitemap refresh failed; existing sitemap was not replaced.", error);
  process.exitCode = 1;
});
