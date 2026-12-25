// Kết nối Supabase: đăng nhập, đọc/ghi số liệu, nghe thay đổi realtime.
import { createClient } from "@supabase/supabase-js";

const URL_ = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = !!(URL_ && KEY);
export const sb = configured ? createClient(URL_, KEY, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
export const EMAIL_DOMAIN = "sonhaphang.app";
export const toEmail = (u) => `${u}@${EMAIL_DOMAIN}`;
export const TABLES = ["profiles", "products", "suppliers", "imports", "payments", "receipts", "notifs"];

const toCamel = (k) => k.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
const toSnake = (k) => k.replace(/[A-Z]/g, (c) => "_" + c.toLowerCase());
const rowIn = (r) => { const o = {}; for (const k in r) o[toCamel(k)] = r[k]; return o; };
const rowOut = (r) => { const o = {}; for (const k in r) if (r[k] !== undefined) o[toSnake(k)] = r[k]; return o; };

export async function loadAll() {
  const out = {};
  await Promise.all(TABLES.map(async (t) => {
    let q = sb.from(t).select("*");
    if (t === "notifs") q = q.order("created_at", { ascending: false }).limit(200);
    const { data, error } = await q;
    if (error) throw error;
    out[t] = (data || []).map(rowIn);
  }));
  return out;
}

export function listen(onChange) {
  const ch = sb.channel("all-changes");
  TABLES.forEach((t) => ch.on("postgres_changes", { event: "*", schema: "public", table: t }, (p) => onChange(t, p.eventType, p.new && Object.keys(p.new).length ? rowIn(p.new) : null, p.old ? rowIn(p.old) : null)));
  ch.subscribe();
  return () => sb.removeChannel(ch);
}

export async function insert(t, data) {
  const { data: row, error } = await sb.from(t).insert(rowOut(data)).select().single();
  if (error) throw error;
  return rowIn(row);
}
export async function update(t, id, data) {
  const { error } = await sb.from(t).update(rowOut(data)).eq("id", id);
  if (error) throw error;
}
export async function remove(t, id) {
  const { error } = await sb.from(t).delete().eq("id", id);
  if (error) throw error;
}

export async function api(path, { method = "GET", body } = {}) {
  const { data } = await sb.auth.getSession();
  const token = data.session?.access_token;
  const r = await fetch(path, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Lỗi ${r.status}`);
  return j;
}
