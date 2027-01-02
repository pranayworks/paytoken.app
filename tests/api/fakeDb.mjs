// In-memory stand-in for the Supabase client, covering the calls the API routes make.
// It mirrors the real database rules that matter here (defaults, token counter, PIN).
import { randomUUID, randomBytes } from "node:crypto";

export const db = { shops: [], menu_items: [], orders: [], token_counters: [], leads: [], testimonials: [], client_payments: [], prospects: [], prospect_visits: [], marketing_activities: [], admin_settings: [], admin_activity: [], plans: [], agreement_acceptances: [], waiter_calls: [], table_sessions: [], shop_members: [], table_reservations: [], table_payments: [], shop_gateways: [], shop_invites: [], team_push_subs: [], food_courts: [] };
export const authUsers = []; // fake Supabase Auth users: { id, email }
export const resetMails = []; // emails Supabase's own reset mail went to
export const fakeUsers = {}; // token -> user
export const fakeRpc = {};
export const missingCols = new Set(); // pretend these columns don't exist yet (database update not run)
export const fakeStorage = {}; // path -> { bytes, contentType } // name -> (args) => ({ data, error })
export const resetDb = () => { for (const k of Object.keys(db)) db[k] = []; authUsers.length = 0; resetMails.length = 0; missingCols.clear(); };
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());

const splitTop = (s) => { const out = []; let depth = 0, cur = ""; for (const ch of s) { if (ch === "(") depth++; if (ch === ")") depth--; if (ch === "," && depth === 0) { out.push(cur); cur = ""; } else cur += ch; } if (cur) out.push(cur); return out; };
const cond = (part) => {
  const m = part.match(/^(and|or)\((.*)\)$/);
  if (m) { const subs = splitTop(m[2]).map(cond); return m[1] === "and" ? (r) => subs.every((f) => f(r)) : (r) => subs.some((f) => f(r)); }
  const [k, op, ...rest] = part.split("."); const v = rest.join(".");
  const val = (x) => (x == null ? x : typeof x === "number" ? x : String(x));
  const ops = { eq: (a) => String(val(a)) === v, neq: (a) => String(val(a)) !== v, gt: (a) => a != null && String(a) > v, gte: (a) => a != null && String(a) >= v, lt: (a) => a != null && String(a) < v, lte: (a) => a != null && String(a) <= v, is: (a) => (v === "null" ? a == null : String(a) === v) };
  return (r) => (ops[op] || (() => true))(r[k]);
};
const orFilter = (expr) => { const subs = splitTop(expr).map(cond); return (r) => subs.some((f) => f(r)); };

class Query {
  constructor(table) { this.table = table; this.filters = []; this.op = "select"; this.opts = {}; this.wantRows = true; }
  select(cols = "*", opts = {}) { if (this.op === "select") { this.cols = cols; this.opts = opts; } this.wantRows = true; return this; }
  insert(row) { this.op = "insert"; this.row = row; this.wantRows = false; return this; }
  update(patch) { this.op = "update"; this.patch = patch; this.wantRows = false; return this; }
  delete() { this.op = "delete"; this.wantRows = false; return this; }
  upsert(row, opts = {}) { this.op = "upsert"; this.row = row; this.onConflict = opts.onConflict; this.wantRows = false; return this; }
  neq(k, v) { this.filters.push((r) => r[k] !== v); return this; }
  eq(k, v) { this.filters.push((r) => r[k] === v); return this; }
  not(k, op, v) { if (op === "is") this.filters.push((r) => (r[k] ?? null) !== v); if (op === "in") { const set = String(v).replace(/^\(|\)$/g, "").split(","); this.filters.push((r) => !set.includes(String(r[k]))); } return this; }
  is(k, v) { this.filters.push((r) => (r[k] ?? null) === v); return this; }
  gte(k, v) { this.filters.push((r) => r[k] >= v); return this; }
  gt(k, v) { this.filters.push((r) => r[k] > v); return this; }
  lt(k, v) { this.filters.push((r) => r[k] < v); return this; }
  lte(k, v) { this.filters.push((r) => r[k] <= v); return this; }
  range(a, b) { this.from0 = a; this.lim = b - a + 1; return this; }
  in(k, vs) { this.filters.push((r) => vs.includes(r[k])); return this; }
  // PostgREST or(): "a.eq.1,and(b.eq.2,c.gt.3)"
  or(expr) { this.filters.push(orFilter(expr)); return this; }
  order() { return this; }
  limit(n) { this.lim = n; return this; }
  maybeSingle() { this.single1 = "maybe"; return this; }
  single() { this.single1 = "one"; return this; }
  rows() { return (db[this.table] ||= []).filter((r) => this.filters.every((f) => f(r))); }
  // Returns only the requested columns, like the real database does.
  shape(r) {
    let out = { ...r };
    if (this.cols && this.cols !== "*") {
      const plain = this.cols.replace(/\w+\([^)]*\)/g, "").split(",").map((c) => c.trim()).filter(Boolean);
      out = {};
      for (const c of plain) {
        const [alias, col] = c.includes(":") ? c.split(":") : [c, c];
        out[alias] = r[col];
      }
    }
    if (this.cols?.includes("shops(")) out.shops = db.shops.find((s) => s.id === r.shop_id) || null;
    return out;
  }
  run() {
    const touched = [this.cols || "", Object.keys(this.row && !Array.isArray(this.row) ? this.row : {}).join(","), Object.keys(this.patch || {}).join(",")].join(",").split(",").map((c) => c.trim());
    const gone = touched.find((c) => missingCols.has(c));
    if (gone) return { data: null, error: { code: "42703", message: `column ${gone} does not exist` } };
    if (this.op === "insert" && Array.isArray(this.row)) {
      const rows = this.row;
      const out = [];
      for (const r of rows) { this.row = r; const res = this.run(); if (res.error) return res; out.push(...(Array.isArray(res.data) ? res.data : [res.data])); }
      this.row = rows;
      return { data: out, error: null };
    }
    if (this.op === "insert") {
      const row = {
        id: randomUUID(), status: "awaiting_payment", day: today(), token: null, created_at: new Date().toISOString(),
        access_code: randomBytes(18).toString("hex"), feedback: null, ready_at: null, pickup_pin: null, status: this.table === "leads" ? "new" : "awaiting_payment", ...this.row,
      };
      if (this.table === "orders" && !(row.amount >= 0)) return { data: null, error: { message: "amount check" } };
      (db[this.table] ||= []).push(row);
      return { data: this.single1 ? this.shape(row) : [this.shape(row)], error: null };
    }
    if (this.op === "upsert") {
      const keyCol = this.onConflict || (this.table === "admin_settings" ? "key" : "id");
      const hit = db[this.table].find((r) => r[keyCol] === this.row[keyCol]);
      if (hit) Object.assign(hit, this.row); else db[this.table].push({ ...this.row });
      return { data: null, error: null };
    }
    if (this.op === "delete") {
      const hit = this.rows();
      db[this.table] = db[this.table].filter((r) => !hit.includes(r));
      return { data: null, error: null };
    }
    if (this.op === "update") {
      const hit = this.rows();
      // Same rule as the real database: an order's total is always more than ₹0.
      if (this.table === "orders" && "amount" in (this.patch || {}) && !(this.patch.amount >= 0) && hit.length) return { data: null, error: { code: "23514", message: "orders_amount_check" } };
      for (const r of hit) Object.assign(r, this.patch);
      return { data: hit.map((r) => this.shape(r)), error: null };
    }
    let rows = this.rows();
    if (this.opts.count) return { count: rows.length, data: this.opts.head ? null : rows, error: null };
    if (this.from0) rows = rows.slice(this.from0);
    if (this.lim) rows = rows.slice(0, this.lim);
    if (this.single1) return { data: rows[0] ? this.shape(rows[0]) : null, error: this.single1 === "one" && !rows[0] ? { message: "no rows" } : null };
    return { data: rows.map((r) => this.shape(r)), error: null };
  }
  then(resolve, reject) { try { resolve(this.run()); } catch (e) { reject(e); } }
}

function markOrderPaid({ p_order_id, p_mode, p_ref }) {
  const o = db.orders.find((r) => r.id === p_order_id);
  if (!o) return { data: null, error: { message: "order not found" } };
  if (o.status !== "awaiting_payment") return { data: o.token, error: null };
  let c = db.token_counters.find((t) => t.shop_id === o.shop_id && t.day === o.day);
  if (!c) db.token_counters.push((c = { shop_id: o.shop_id, day: o.day, last_token: 0 }));
  c.last_token += 1;
  Object.assign(o, { status: "paid", token: c.last_token, payment_mode: p_mode, payment_ref: p_ref, paid_at: new Date().toISOString(),
    pickup_pin: String(randomBytes(2).readUInt16BE() % 10000).padStart(4, "0") });
  return { data: o.token, error: null };
}

export function supabaseAdmin() {
  return {
    from: (t) => new Query(t),
    storage: {
      from: (bucket) => ({
        upload: async (path, buf, opts) => { fakeStorage[`${bucket}/${path}`] = { bytes: buf.length, contentType: opts?.contentType }; return { data: { path }, error: null }; },
        remove: async (paths) => { for (const x of paths) delete fakeStorage[`${bucket}/${x}`]; return { data: [], error: null }; },
        createSignedUrl: async (path, secs) => ({ data: fakeStorage[`${bucket}/${path}`] ? { signedUrl: `https://fake.supabase.co/storage/v1/object/sign/${bucket}/${path}?token=t&e=${secs}` } : null, error: null }),
        getPublicUrl: (path) => ({ data: { publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${path}` } }),
      }),
    },
    auth: {
      admin: {
        createUser: async ({ email }) => {
          if (authUsers.some((u) => u.email === email)) return { data: { user: null }, error: { message: "A user with this email address has already been registered" } };
          const user = { id: randomUUID(), email };
          authUsers.push(user);
          return { data: { user }, error: null };
        },
        generateLink: async ({ type, email, options }) => {
          const user = authUsers.find((u) => u.email === email);
          if (!user) return { data: null, error: { message: "User not found" } };
          return { data: { user, properties: { action_link: `https://auth.test/verify?type=${type}&redirect_to=${encodeURIComponent(options?.redirectTo || "")}` } }, error: null };
        },
        getUserById: async (id) => ({ data: { user: authUsers.find((u) => u.id === id) || null }, error: null }),
        updateUserById: async (id, attrs) => {
          const u = authUsers.find((x) => x.id === id);
          if (!u) return { data: null, error: { message: "User not found" } };
          if (attrs.password && attrs.password.length < 6) return { data: null, error: { message: "Password should be at least 6 characters" } };
          Object.assign(u, attrs);
          return { data: { user: u }, error: null };
        },
        listUsers: async ({ page }) => ({ data: { users: page === 1 ? [...authUsers] : [] }, error: null }),
      },
      resetPasswordForEmail: async (email) => { resetMails.push(email); return { data: {}, error: null }; },
      getUser: async (token) => (fakeUsers[token] ? { data: { user: fakeUsers[token] }, error: null } : { data: { user: null }, error: { message: "bad token" } }) },
    rpc: async (name, args) => (name === "mark_order_paid" ? markOrderPaid(args) : fakeRpc[name] ? fakeRpc[name](args) : { data: null, error: { message: "unknown rpc" } }),
  };
}
