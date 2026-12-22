import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: process.env.EYE_STANDALONE === "1" ? "standalone" : undefined,
  async rewrites() {
    if (process.env.EYE_INTEGRATED === "1")
      return [
        {
          source: "/console/:path*",
          destination: "http://operations:8765/:path*",
        },
        {
          source: "/api/v1/:path*",
          destination: "http://cases:8000/api/v1/:path*",
        },
        {
          source: "/health/:path*",
          destination: "http://cases:8000/health/:path*",
        },
      ];
    return process.env.EYE_STANDALONE === "1"
      ? []
      : [
          {
            source: "/console/:path*",
            destination: "http://127.0.0.1:8765/:path*",
          },
        ];
  },
  env: {
    NEXT_PUBLIC_OPERATIONS:
      process.env.EYE_STANDALONE === "1" && process.env.EYE_INTEGRATED !== "1"
        ? "off"
        : "on",
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
