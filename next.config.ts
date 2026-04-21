import type { NextConfig } from "next";

const config: NextConfig = {
  reactStrictMode: true,
  // typedRoutes: disabled in Phase 2 — dynamic route generation outpaces
  // the typed-routes build cache. Re-enable later when routes stabilise.
  experimental: {},
};

export default config;
