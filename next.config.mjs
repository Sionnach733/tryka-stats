/** @type {import('next').NextConfig} */
const nextConfig = {
  // better-sqlite3 is a native module — keep it external in the server bundle.
  serverExternalPackages: ["better-sqlite3"],

  experimental: {
    agentUpgrade: "security",
  },

  // Sitemap files sit at the site root because a sitemap in a folder may only
  // count for pages under that folder.
  async rewrites() {
    return [{ source: "/sitemap-:name([a-z0-9-]+)\\.xml", destination: "/sitemaps/:name" }];
  },

  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
