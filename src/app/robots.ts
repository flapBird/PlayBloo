import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/constants";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Internal search results (Google recommends not crawling them) and all
      // their parameter permutations — every variant is a noindex listing and
      // each hit is a full dynamic render. The bare /search page stays
      // crawlable: it links the game and guide pages robots may otherwise
      // discover late. As of the 2026-11-22 homepage rows, no internal entry
      // links parameterised /search URLs any more.
      disallow: ["/admin/", "/search?q=", "/search?*view=", "/search?*sort=", "/search?*page=", "/search?*category=", "/search?*playMode=", "/search?*platform=", "/search?*price=", "/search?*status="],
    },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
