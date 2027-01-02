import { renderLinks, sitemapLinks, xmlResponse } from "@/lib/sitemap";

export const dynamic = "force-dynamic";

/** Served as /sitemap-<name>.xml through a rewrite in next.config.mjs. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const links = sitemapLinks((await params).name);
  return links ? xmlResponse(renderLinks(links)) : new Response("Not found", { status: 404 });
}
