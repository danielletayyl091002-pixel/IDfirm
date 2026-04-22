import type { NextConfig } from "next";

const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    // Restrictive default: deny camera/mic/geolocation/interest-cohort.
    value: "camera=(), microphone=(), geolocation=(), interest-cohort=(), payment=(), usb=()",
  },
];

const config: NextConfig = {
  reactStrictMode: true,
  experimental: { typedRoutes: true },
  async headers() {
    // Apply to all routes except /portal/:token — client-facing portal may
    // need iframe embedding (e.g., email clients, preview cards) in future.
    // Portal pages still get X-Content-Type-Options and Referrer-Policy via
    // the portal-safe subset below.
    const PORTAL_SAFE_HEADERS = SECURITY_HEADERS.filter((h) => h.key !== "X-Frame-Options");
    return [
      { source: "/portal/:token*", headers: PORTAL_SAFE_HEADERS },
      { source: "/((?!portal/).*)", headers: SECURITY_HEADERS },
    ];
  },
};

export default config;
