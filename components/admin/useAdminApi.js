"use client";
import { useCallback } from "react";
import { supabaseBrowser } from "@/lib/supabaseBrowser";

// Calls a Paytoken-team API with the signed-in team member's session.
export function useAdminApi(path) {
  return useCallback(async (method, body, query = "") => {
    const { data } = await supabaseBrowser().auth.getSession();
    const r = await fetch(path + query, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session?.access_token || ""}` },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await r.json().catch(() => ({}));
    return { ok: r.ok, status: r.status, ...json };
  }, [path]);
}
