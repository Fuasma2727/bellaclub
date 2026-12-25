import type { NextConfig } from "next";
import { explicitContentHeader } from "./lib/explicitContentSeo";

const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self' https://checkout.wompi.co",
  "img-src 'self' data: blob: https://pp-profile-photos-cdn.b-cdn.net",
  "media-src 'self' blob: https://pp-profile-photos-cdn.b-cdn.net",
  "font-src 'self' data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.gstatic.com https://apis.google.com https://checkout.wompi.co",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com https://*.firebaseapp.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://checkout.wompi.co https://production.wompi.co https://wa.me",
  "frame-src 'self' https://checkout.wompi.co https://*.firebaseapp.com",
  "upgrade-insecure-requests",
].join("; ");

const noStorePrivateHeaders = [
  {
    key: "Cache-Control",
    value: "private, no-store, no-cache, max-age=0, must-revalidate",
  },
  {
    key: "Pragma",
    value: "no-cache",
  },
  {
    key: "X-Robots-Tag",
    value: "noindex, nofollow, noarchive",
  },
];

const explicitPublicRouteSources = [
  "/",
  "/escorts/:path*",
  "/prepagos/:path*",
  "/prestadores/:path*",
  "/acompanantes/:path*",
  "/damas-de-compania/:path*",
  "/chicas/:path*",
  "/masajistas/:path*",
  "/universitarias/:path*",
  "/putas/:path*",
  "/telefono/:path*",
];

const nextConfig: NextConfig = {
  // Keep the native decoder and its executable available in the server build.
  serverExternalPackages: ["ffmpeg-static", "@derhuerst/ffprobe-static"],
  outputFileTracingIncludes: {
    "/api/media-preview": ["./node_modules/ffmpeg-static/ffmpeg*"],
    "/api/provider-daily-video": [
      "./node_modules/ffmpeg-static/ffmpeg*",
      "./node_modules/@derhuerst/ffprobe-static/ffprobe*",
    ],
    "/api/provider-gallery-video": [
      "./node_modules/ffmpeg-static/ffmpeg*",
      "./node_modules/@derhuerst/ffprobe-static/ffprobe*",
    ],
  },
  experimental: {
    proxyClientMaxBodySize: "170mb",
  },
  turbopack: {
    root: process.cwd(),
  },
  async redirects() {
    return [
      {
        source: "/prestadores",
        destination: "/escorts",
        permanent: true,
      },
      {
        source: "/prestadores/:citySlug",
        destination: "/escorts/:citySlug",
        permanent: true,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "Content-Security-Policy",
            value: csp,
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains; preload",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "X-Permitted-Cross-Domain-Policies",
            value: "none",
          },
          {
            key: "Cross-Origin-Opener-Policy",
            value: "same-origin",
          },
          {
            key: "Cross-Origin-Resource-Policy",
            value: "same-origin",
          },
          {
            key: "X-DNS-Prefetch-Control",
            value: "on",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          {
            key: "Permissions-Policy",
            value:
              "camera=(), microphone=(), geolocation=(), payment=(self)",
          },
        ],
      },
      // Only the two public favicon files may be embedded by other origins.
      ...["/favicon.ico", "/favicon.png"].map((source) => ({
        source,
        headers: [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }],
      })),
      ...explicitPublicRouteSources.map((source) => ({
        source,
        headers: [explicitContentHeader],
      })),
      {
        source: "/api/private-media",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/admin/:path*",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/dashboard/:path*",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/prestador/:path*",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/usuario/:path*",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/login",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/register",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/wompi/:path*",
        headers: noStorePrivateHeaders,
      },
      {
        source: "/api/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, no-cache, max-age=0, must-revalidate",
          },
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow",
          },
        ],
      },
      {
        source: "/api/provider-gallery-video",
        headers: [
          {
            key: "Cache-Control",
            value: "private, no-store, no-transform",
          },
        ],
      },
    ];
  },
  images: {
    formats: ["image/webp"],
    minimumCacheTTL: 3600,
    maximumRedirects: 0,
    qualities: [72, 75],
    // Never proxy authenticated API responses into the public image cache.
    localPatterns: [
      { pathname: "/default-avatar.png", search: "" },
      { pathname: "/logo.png", search: "" },
      { pathname: "/logo.jpg", search: "" },
      { pathname: "/og-image.png", search: "" },
      { pathname: "/_next/static/media/**", search: "" },
    ],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "pp-profile-photos-cdn.b-cdn.net",
        port: "",
        pathname: "/**",
        search: "",
      },
    ],
  },
};

export default nextConfig;
