import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Uploaded plans/photos go through route handlers; keep request bodies bounded.
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
  // The PDF route reads its embedded fonts from disk at run time.
  outputFileTracingIncludes: { "/api/orders/[id]/pdf": ["./src/assets/fonts/*.ttf"] },
  poweredByHeader: false,
};

export default nextConfig;
