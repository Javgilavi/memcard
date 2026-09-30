import { existsSync } from "node:fs";
import type { NextConfig } from "next";

// One .env at the repo root serves every app.
const rootEnv = new URL("../../.env", import.meta.url);
if (existsSync(rootEnv)) process.loadEnvFile(rootEnv);

const nextConfig: NextConfig = {
  transpilePackages: ["@memcard/core", "@memcard/db"],
  poweredByHeader: false,
  experimental: {
    // Avatar uploads are capped at 4 MB in lib/media.ts; this leaves room for form overhead.
    serverActions: { bodySizeLimit: "5mb" },
  },
};

export default nextConfig;
