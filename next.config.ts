import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The dev server's page scripts load only from an origin Next.js trusts.
  // Both local names are trusted so the owner can open either one.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  poweredByHeader: false,
  serverExternalPackages: ["pdfkit"],
  experimental: {
    // A visited page stays in this browser session's router cache briefly, so
    // moving between tabs does not repeat the same server round trip. The
    // cache is per browser session and the server never caches tenant data.
    staleTimes: {
      dynamic: 30,
    },
    // Server Actions are limited to same-origin requests by Next.js itself.
    serverActions: {
      bodySizeLimit: "2mb",
    },
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
