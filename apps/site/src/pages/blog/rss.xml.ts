/** /blog/rss.xml: static RSS 2.0 feed built from @web/lib/blog. */
import type { APIRoute } from "astro";
import { buildRssXml } from "@web/lib/blog";

export const GET: APIRoute = () =>
  new Response(buildRssXml(), {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
    },
  });
