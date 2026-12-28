// Test-only: re-export Next's CommonJS server helpers as ES module exports.
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const pkg = require("../../node_modules/next/server.js");
export const NextResponse = pkg.NextResponse;
export const NextRequest = pkg.NextRequest;
export const after = (fn) => { Promise.resolve().then(fn).catch(() => {}); };
