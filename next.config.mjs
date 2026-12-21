import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Which version of the site this build is (Vercel's commit id). Open screens compare it with /api/version to know when to refresh.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || "dev" },
  poweredByHeader: false, // don't tell visitors which framework runs the site
  // Security headers on every page and API answer.
  async headers() {
    return [{
      source: "/(.*)",
      headers: [
        // Always HTTPS, for 2 years.
        { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        // No other website can show Paytoken inside a frame (stops click-jacking). Our own demo frame still works.
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'; form-action 'self' https:; upgrade-insecure-requests" },
        // Files are only treated as what they say they are.
        { key: "X-Content-Type-Options", value: "nosniff" },
        // Other sites see only "paytoken-app.vercel.app", never a full link (links carry order codes).
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        // Only what Paytoken uses: the camera (food photo), USB and serial (receipt printers). No microphone or location.
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), usb=(self), serial=(self), browsing-topics=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
      ],
    }];
  },
};

// Sends errors to Sentry. Source maps upload only when SENTRY_AUTH_TOKEN is set in Vercel (optional).
export default withSentryConfig(nextConfig, {
  org: "pay-token",
  project: "paytoken-web",
  silent: true,
  tunnelRoute: "/monitoring", // errors go through our own site, so ad blockers don't drop them
  sourcemaps: { disable: !process.env.SENTRY_AUTH_TOKEN },
  telemetry: false,
});
