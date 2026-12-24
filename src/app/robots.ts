import type { MetadataRoute } from "next";

/**
 * milife is a single-user private life OS: every meaningful surface sits behind
 * the allowlisted magic-link login, and the only public route (`/landing`) is
 * still template copy. Nothing here should ever appear in a search index, so
 * the whole origin opts out.
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", disallow: "/" },
  };
}
