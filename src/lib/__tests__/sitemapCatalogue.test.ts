// @vitest-environment node
import { describe, it, expect, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fetchCompleteCatalogue, replaceSitemapAfterReads } from "../../../scripts/sitemap-catalogue";

const options = {
  endpoint: "https://fixture.invalid",
  key: "fixture",
  table: "events" as const,
  params: { select: "id", event_date: "gte.2026-12-24", verification_status: "neq.quarantined" },
  sortKey: "id" as const,
};
const page = (ids: string[], range: string) =>
  new Response(JSON.stringify(ids.map(id => ({ id }))), {
    headers: { "Content-Range": range, "Content-Type": "application/json" },
  });

describe("complete public catalogue reads", () => {
  it("includes every page, even when the server returns fewer rows than requested", async () => {
    const request = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(page(["diamond", "red"], "0-1/3"))
      .mockResolvedValueOnce(page(["february"], "2-2/3"));
    expect(await fetchCompleteCatalogue({ ...options, fetcher: request })).toEqual([
      { id: "diamond" }, { id: "red" }, { id: "february" },
    ]);
    const url = new URL(String(request.mock.calls[1][0]));
    expect(url.searchParams.get("offset")).toBe("2");
    expect(url.searchParams.get("order")).toBe("id.asc");
    expect(url.searchParams.get("verification_status")).toBe("neq.quarantined");
    expect(url.searchParams.get("event_date")).toBe("gte.2026-12-24");
    expect(request.mock.calls[0][1]?.headers).toMatchObject({ Prefer: "count=exact" });
  });
  it("allows a confirmed empty catalogue", async () => {
    expect(await fetchCompleteCatalogue({ ...options, fetcher: vi.fn().mockResolvedValue(page([], "*/0")) })).toEqual([]);
  });
  it.each([503, 401, 429])("rejects HTTP %s rather than treating it as empty", async status => {
    await expect(fetchCompleteCatalogue({ ...options, fetcher: vi.fn().mockResolvedValue(new Response("error", { status })) }))
      .rejects.toThrow(`HTTP ${status}`);
  });
  it("rejects a network failure", async () => {
    await expect(fetchCompleteCatalogue({ ...options, fetcher: vi.fn().mockRejectedValue(new Error("network unavailable")) }))
      .rejects.toThrow("network unavailable");
  });
  it.each([
    ["unknown total", ["a"], "0-0/*"],
    ["inconsistent range", ["a"], "0-1/2"],
    ["empty partial page", [], "*/2"],
    ["duplicate IDs", ["a", "a"], "0-1/2"],
    ["unsafe path", ["../admin"], "0-0/1"],
  ] as const)("rejects %s", async (_name, ids, range) => {
    await expect(fetchCompleteCatalogue({ ...options, fetcher: vi.fn().mockResolvedValue(page([...ids], range)) })).rejects.toThrow();
  });
  it("rejects changing totals across pages", async () => {
    const request = vi.fn().mockResolvedValueOnce(page(["a"], "0-0/2"))
      .mockResolvedValueOnce(page(["b"], "1-1/3"));
    await expect(fetchCompleteCatalogue({ ...options, fetcher: request })).rejects.toThrow("changed during pagination");
  });
  it("rejects malformed JSON and unexpected object data", async () => {
    for (const body of ["invalid JSON", '{"error":"unexpected"}']) {
      await expect(fetchCompleteCatalogue({ ...options, fetcher: vi.fn().mockResolvedValue(new Response(body, {headers: {"Content-Range":"0-0/1"}})) })).rejects.toThrow();
    }
  });
  it("rejects overlap even when a later page claims to have the correct range", async () => {
    const request = vi.fn().mockResolvedValueOnce(page(["a"], "0-0/2"))
      .mockResolvedValueOnce(page(["a"], "1-1/2"));
    await expect(fetchCompleteCatalogue({ ...options, fetcher: request })).rejects.toThrow("duplicate");
  });
});

describe("atomic sitemap replacement", () => {
  it("keeps the existing sitemap byte-for-byte when a later catalogue fails", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sitemap-test-"));
    try {
      const path = join(dir, "sitemap.xml");
      writeFileSync(path, "<urlset>existing</urlset>");
      const request = vi.fn().mockResolvedValueOnce(page(["a"], "0-0/2"))
        .mockResolvedValueOnce(new Response("error", {status: 503}));
      await expect(replaceSitemapAfterReads(path, async () => {
        await fetchCompleteCatalogue({ ...options, fetcher: request });
        return "<urlset>new</urlset>";
      })).rejects.toThrow("HTTP 503");
      expect(readFileSync(path, "utf8")).toBe("<urlset>existing</urlset>");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("replaces the old sitemap only after all reads succeed", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sitemap-test-"));
    try {
      const path = join(dir, "sitemap.xml");
      writeFileSync(path, "old");
      await replaceSitemapAfterReads(path, async () => "<urlset>complete</urlset>");
      expect(readFileSync(path, "utf8")).toBe("<urlset>complete</urlset>");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
