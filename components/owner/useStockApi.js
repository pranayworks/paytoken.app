"use client";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

// Calls /api/shops/<id>/stock with the signed-in user's token.
export async function stockApi(shopId, { method = "GET", body, day } = {}) {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(`/api/shops/${shopId}/stock${day ? `?day=${day}` : ""}`, {
    method, headers: { Authorization: `Bearer ${data.session?.access_token || ""}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined, cache: "no-store",
  }).catch(() => null);
  const j = r ? await r.json().catch(() => ({})) : { error: "No internet. Please try again." };
  return r?.ok ? j : { error: j.error || "Something went wrong." };
}
