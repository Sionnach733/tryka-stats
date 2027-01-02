import { describe, it, expect } from "vitest";
import {
  LINKS_PER_FILE,
  fileNames,
  pageLinks,
  renderIndex,
  renderLinks,
  sitemapLinks,
  sitemapNames,
} from "@/lib/sitemap";
import { getAllAthleteSlugs } from "@/lib/athletes";
import { getAllResultIds } from "@/lib/queries";

describe("fileNames", () => {
  it("adds a file only when the last one is full", () => {
    expect(fileNames("results", 0)).toEqual([]);
    expect(fileNames("results", LINKS_PER_FILE)).toEqual(["results-1"]);
    expect(fileNames("results", LINKS_PER_FILE + 1)).toEqual(["results-1", "results-2"]);
  });

  it("stays under the sitemap limit", () => {
    expect(LINKS_PER_FILE).toBeLessThanOrEqual(50_000);
  });
});

describe("sitemap files", () => {
  const paths = sitemapNames().flatMap((name) => sitemapLinks(name)!.map((l) => l.path));
  const all = new Set(paths);

  it("list every athlete, result and page exactly once", () => {
    expect(all.size).toBe(paths.length);
    expect(paths.length).toBe(getAllAthleteSlugs().length + getAllResultIds().length + pageLinks().length);
    expect(getAllAthleteSlugs().every((slug) => all.has(`/athletes/${slug}`))).toBe(true);
    expect(getAllResultIds().every(({ id }) => all.has(`/results/${id}`))).toBe(true);
  });

  it("only contain paths that are safe in XML", () => {
    expect(paths.filter((p) => !/^\/[a-z0-9/-]*$/.test(p))).toEqual([]);
  });

  it("include the main pages but not login or the API", () => {
    for (const path of [
      "/",
      "/races",
      "/races/dublin-series-2-race-1",
      "/stations",
      "/stations/ski-erg",
      "/calculator",
      "/hall-of-fame",
      "/contact",
      "/privacy",
      "/terms",
    ]) {
      expect(all.has(path), path).toBe(true);
    }
    expect(paths.filter((p) => /^\/(login|api)/.test(p))).toEqual([]);
  });

  it("don't exist under other names", () => {
    for (const name of ["results-0", "results-999", "results", "athletes-01", "other-1", ""]) {
      expect(sitemapLinks(name), name).toBeNull();
    }
  });
});

describe("rendering", () => {
  it("writes the index and the links with full addresses", () => {
    expect(renderIndex(["pages", "results-1"])).toContain(
      "<loc>https://trykastats.com/sitemap-pages.xml</loc></sitemap>\n<sitemap><loc>https://trykastats.com/sitemap-results-1.xml</loc>",
    );
    expect(renderLinks([{ path: "/races", changefreq: "monthly", priority: 0.8 }])).toContain(
      "<url><loc>https://trykastats.com/races</loc><changefreq>monthly</changefreq><priority>0.8</priority></url>",
    );
  });
});
