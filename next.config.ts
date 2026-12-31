import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  devIndicators: false, // the button covers content on phones, and takes the first Tab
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
