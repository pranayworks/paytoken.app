"use client";
import { useCallback } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

// Pages already seen in the last 60 seconds open instantly from memory (then refresh quietly for next time).
// Any change (POST, PUT, DELETE) anywhere clears the memory, so after an action every page loads fresh.
const cache = new Map(); // url -> { at, value }
const FRESH_MS = 60000;
let token = null; // the session token, read once and reused (saves a step on every call)

async function authHeader() {
  if (!token || token.exp * 1000 - Date.now() < 60000) {
    const { data } = await supabaseBrowser().auth.getSession();
    token = data.session ? { value: data.session.access_token, exp: data.session.expires_at || 0 } : null;
  }
  return `Bearer ${token?.value || ""}`;
}

async function send(url, method, body) {
  const r = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json", Authorization: await authHeader() },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, ...json };
}

// Calls a Paytoken-team API with the signed-in team member's session.
export function useAdminApi(path) {
  return useCallback(async (method, body, query = "") => {
    const url = path + query;
    if (method === "GET") {
      const hit = cache.get(url);
      if (hit && Date.now() - hit.at < FRESH_MS) {
        // Show it now; get a fresh copy in the background for the next visit.
        send(url, "GET").then((v) => { if (v.ok && cache.get(url) === hit) cache.set(url, { at: Date.now(), value: v }); }).catch(() => {});
        return hit.value;
      }
      const v = await send(url, "GET");
      if (v.ok) cache.set(url, { at: Date.now(), value: v });
      return v;
    }
    cache.clear(); // something changed: every page loads fresh next time
    return send(url, method, body);
  }, [path]);
}
