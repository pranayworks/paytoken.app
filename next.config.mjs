import { withSentryConfig } from "@sentry/nextjs/config";

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Which version of the site this build is (Vercel's commit id). Open screens compare it with /api/version to know when to refresh.
  env: { NEXT_PUBLIC_BUILD_ID: process.env.VERCEL_GIT_COMMIT_SHA || "dev" },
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
