import { test, expect } from "@playwright/test";

const locs = (xml: string) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);

test("robots.txt leads to a sitemap index whose files all load", async ({ request }) => {
  const robots = await (await request.get("/robots.txt")).text();
  expect(robots).toContain("Sitemap: https://trykastats.com/sitemap.xml");

  const index = await request.get("/sitemap.xml");
  expect(index.headers()["content-type"]).toContain("xml");
  const files = locs(await index.text());
  expect(files).toEqual(expect.arrayContaining(["/sitemap-pages.xml", "/sitemap-athletes-1.xml", "/sitemap-results-1.xml"]));

  for (const file of files) {
    const res = await request.get(file);
    expect(res.status(), file).toBe(200);
    expect(res.headers()["content-type"], file).toContain("xml");
    const links = locs(await res.text());
    expect(links.length, file).toBeGreaterThan(0);
    expect((await request.get(links[links.length - 1])).status(), links[links.length - 1]).toBe(200);
  }
});

test("every main page in the sitemap loads", async ({ request }) => {
  const pages = locs(await (await request.get("/sitemap-pages.xml")).text());
  const statuses = await Promise.all(pages.map(async (p) => `${p} ${(await request.get(p)).status()}`));
  expect(statuses).toEqual(pages.map((p) => `${p} 200`));
});

test("a sitemap file that doesn't exist returns 404", async ({ request }) => {
  expect((await request.get("/sitemap-results-999.xml")).status()).toBe(404);
});
