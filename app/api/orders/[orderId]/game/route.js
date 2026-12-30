import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isUuid, indiaToday } from "@/lib/format";
import { safeEqual } from "@/lib/secure";
import { GAMES, cleanScore, challengeFor } from "@/lib/games";

export const dynamic = "force-dynamic";
const fail = (error, status = 400) => NextResponse.json({ error }, { status });
const missing = (e) => /game_scores|does not exist|schema cache/i.test(String(e?.message || ""));

// The order, only with its secret link code, only if it is paid and from today.
async function orderOf(req, orderId) {
  const code = new URL(req.url).searchParams.get("c");
  if (!isUuid(orderId) || !code || code.length > 200) return null;
  const db = supabaseAdmin();
  const { data: o } = await db.from("orders").select("id, shop_id, token, status, access_code, day").eq("id", orderId).maybeSingle();
  if (!o || !safeEqual(o.access_code, code)) return null;
  return { db, o };
}

async function board(db, shopId, day, game) {
  const { data, error } = await db.from("game_scores").select("order_id, token, score").eq("shop_id", shopId).eq("day", day).eq("game", game).order("score", { ascending: false }).limit(10);
  if (error) return { top: [], ready: !missing(error) };
  const rows = [...(data || [])].sort((a, b) => b.score - a.score).slice(0, 10);
  return { top: rows.map((r) => ({ token: r.token, score: r.score, mine: false, id: r.order_id })), ready: true };
}

// GET ?c=&game=: today's top 10 at this shop, my best, and today's challenge.
export async function GET(req, { params }) {
  const { orderId } = await params;
  const me = await orderOf(req, orderId);
  if (!me) return fail("Not found", 404);
  const game = new URL(req.url).searchParams.get("game");
  if (!GAMES[game]) return fail("Invalid request");
  const day = indiaToday();
  const { top, ready } = await board(me.db, me.o.shop_id, day, game);
  const { data: mine } = ready ? await me.db.from("game_scores").select("score").eq("order_id", orderId).eq("game", game).maybeSingle() : { data: null };
  return NextResponse.json({
    day, challenge: challengeFor(game, day), ready,
    top: top.map(({ id, ...r }) => ({ ...r, mine: id === orderId })),
    best: mine?.score ?? null,
  });
}

// POST ?c= { game, score }: keeps the best score of this order. Only paid orders from today.
export async function POST(req, { params }) {
  const { orderId } = await params;
  const me = await orderOf(req, orderId);
  if (!me) return fail("Not found", 404);
  const b = await req.json().catch(() => null);
  const game = b?.game;
  const score = cleanScore(game, b?.score);
  if (!GAMES[game] || score === null) return fail("Invalid score");
  if (!["paid", "handed_over"].includes(me.o.status)) return fail("Pay first to save your score.", 409);
  const day = indiaToday();
  if (me.o.day && String(me.o.day).slice(0, 10) !== day) return fail("Scores are for today's orders only.", 409);
  const { data: had, error } = await me.db.from("game_scores").select("id, score, plays").eq("order_id", orderId).eq("game", game).maybeSingle();
  if (error) return fail(missing(error) ? "Scores can't be saved yet." : "Could not save. Please try again.", missing(error) ? 503 : 500);
  if (had && had.plays >= GAMES[game].maxPlays) return fail("That's a lot of games! Scores are saved for this order.", 429);
  const now = new Date().toISOString();
  const res = had
    ? await me.db.from("game_scores").update({ score: Math.max(had.score, score), plays: had.plays + 1, updated_at: now }).eq("id", had.id)
    : await me.db.from("game_scores").insert({ shop_id: me.o.shop_id, order_id: orderId, day, game, token: Number(me.o.token) || 0, score, plays: 1 });
  if (res.error) return fail("Could not save. Please try again.", 500);
  const { top } = await board(me.db, me.o.shop_id, day, game);
  const best = Math.max(had?.score ?? 0, score);
  const rank = top.findIndex((r) => r.id === orderId);
  return NextResponse.json({ ok: true, best, rank: rank >= 0 ? rank + 1 : null, top: top.map(({ id, ...r }) => ({ ...r, mine: id === orderId })) });
}
