// Test-only module resolver: maps "@/..." to the project, swaps the real Supabase
// client for an in-memory fake, and lets the gateway modules be faked too.
import { pathToFileURL } from "node:url";
import path from "node:path";
const root = path.resolve(new URL("../..", import.meta.url).pathname);
const fakes = {
  "@/lib/supabaseAdmin": pathToFileURL(path.join(root, "tests/api/fakeDb.mjs")).href,
  "@/lib/cashfree": pathToFileURL(path.join(root, "tests/api/fakeCashfree.mjs")).href,
  "@/lib/phonepe": pathToFileURL(path.join(root, "tests/api/fakePhonepe.mjs")).href,
  "web-push": pathToFileURL(path.join(root, "tests/api/fakeWebPush.mjs")).href,
};
export async function resolve(specifier, context, next) {
  if (fakes[specifier]) return { url: fakes[specifier], shortCircuit: true };
  if (specifier === "next/server") return { url: pathToFileURL(path.join(root, "tests/api/nextServerShim.mjs")).href, shortCircuit: true };
  if (specifier === "next/cache") return { url: "data:text/javascript,export const revalidatePath = () => {};", shortCircuit: true };
  if (specifier === "server-only") return { url: "data:text/javascript,", shortCircuit: true };
  if (specifier.startsWith("@/")) {
    let p = path.join(root, specifier.slice(2));
    if (!path.extname(p)) p += ".js";
    return { url: pathToFileURL(p).href, shortCircuit: true };
  }
  return next(specifier, context);
}
