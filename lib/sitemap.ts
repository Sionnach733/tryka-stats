import { getAllAthleteSlugs } from "@/lib/athletes";
import { slugify } from "@/lib/format";
import { getAllRaces, getAllResultIds } from "@/lib/queries";
import { STATIONS } from "@/lib/stations-content";

// The sitemap is an index at /sitemap.xml that lists one file for the main
// pages and numbered files for athletes and results. The files are worked out
// from the database on each request, so a new race needs no deploy.

const SITE = "https://trykastats.com";

/** Links per file. The sitemap limit is 50,000. */
export const LINKS_PER_FILE = 20_000;

type Link = { path: string; changefreq: "weekly" | "monthly" | "yearly"; priority: number };

/** Every public page that isn't an athlete or a result. */
export function pageLinks(): Link[] {
  const races = getAllRaces().map((r) => `/races/${slugify(r.race_name)}`);
  const stations = STATIONS.map((s) => `/stations/${s.slug}`);
  return [
    { path: "/", changefreq: "weekly", priority: 1 },
    ...["/races", "/hall-of-fame", "/calculator", "/stations", ...races, ...stations].map(
      (path): Link => ({ path, changefreq: "monthly", priority: 0.8 }),
    ),
    ...["/contact", "/privacy", "/terms"].map(
      (path): Link => ({ path, changefreq: "yearly", priority: 0.2 }),
    ),
  ];
}

/** Names of the numbered files needed for `count` links: "results-1", "results-2"... */
export function fileNames(prefix: string, count: number): string[] {
  return Array.from({ length: Math.ceil(count / LINKS_PER_FILE) }, (_, i) => `${prefix}-${i + 1}`);
}

/** Names of all the sitemap files, as used in /sitemap-<name>.xml. */
export function sitemapNames(): string[] {
  return [
    "pages",
    ...fileNames("athletes", getAllAthleteSlugs().length),
    ...fileNames("results", getAllResultIds().length),
  ];
}

/** The links in one sitemap file, or null if there is no such file. */
export function sitemapLinks(name: string): Link[] | null {
  if (name === "pages") return pageLinks();
  const match = /^(athletes|results)-([1-9]\d*)$/.exec(name);
  if (!match) return null;
  const from = (Number(match[2]) - 1) * LINKS_PER_FILE;
  const to = from + LINKS_PER_FILE;
  const links: Link[] =
    match[1] === "athletes"
      ? getAllAthleteSlugs()
          .slice(from, to)
          .map((slug) => ({ path: `/athletes/${slug}`, changefreq: "monthly", priority: 0.8 }))
      : getAllResultIds()
          .slice(from, to)
          .map(({ id }) => ({ path: `/results/${id}`, changefreq: "yearly", priority: 0.7 }));
  return links.length > 0 ? links : null;
}

const HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';
const XMLNS = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

// Paths are slugs and numbers, so nothing in them needs escaping for XML.
export function renderIndex(names: string[]): string {
  const files = names.map((n) => `<sitemap><loc>${SITE}/sitemap-${n}.xml</loc></sitemap>\n`);
  return `${HEADER}<sitemapindex ${XMLNS}>\n${files.join("")}</sitemapindex>\n`;
}

export function renderLinks(links: Link[]): string {
  const urls = links.map(
    (l) =>
      `<url><loc>${SITE}${l.path === "/" ? "" : l.path}</loc><changefreq>${l.changefreq}</changefreq><priority>${l.priority}</priority></url>\n`,
  );
  return `${HEADER}<urlset ${XMLNS}>\n${urls.join("")}</urlset>\n`;
}

export function xmlResponse(xml: string): Response {
  return new Response(xml, { headers: { "Content-Type": "application/xml" } });
}
