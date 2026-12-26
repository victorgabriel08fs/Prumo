import type { MetadataRoute } from "next";

// Private app: nothing here should be crawled, except by LinkedIn, which reads the page to build the
// link preview. X-Robots-Tag (next.config.ts) keeps every page out of search results.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "LinkedInBot", allow: "/" },
      { userAgent: "*", disallow: "/" },
    ],
  };
}
