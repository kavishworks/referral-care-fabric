import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static SPA export ONLY for the Mule-host build (BUILD_TARGET=export), so the
  // whole UI can be served by referral-care-ui-host on CloudHub 2. In plain
  // `next dev`/`next build` the /api/* route handlers stay active for local use.
  ...(process.env.BUILD_TARGET === "export"
    ? { output: "export" as const, images: { unoptimized: true } }
    : {}),
};

export default nextConfig;
