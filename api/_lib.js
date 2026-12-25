// Dùng chung cho các hàm máy chủ. File bắt đầu bằng "_" nên Vercel không coi là một đường dẫn.
import { timingSafeEqual } from "node:crypto";

export const env = (k) => process.env[k] || "";
export const SB_URL = () => (env("SUPABASE_URL") || env("VITE_SUPABASE_URL")).replace(/\/$/, "");
export const SB_ANON = () => env("SUPABASE_ANON_KEY") || env("VITE_SUPABASE_ANON_KEY");
export const SB_SERVICE = () => env("SUPABASE_SERVICE_ROLE_KEY");
export const EMAIL_DOMAIN = "sonhaphang.app";
export const toEmail = (u) => `${u}@${EMAIL_DOMAIN}`;

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}
export const fail = (msg, status = 400) => json({ error: msg }, status);

export function safeEqual(a, b) {
  const x = Buffer.from(String(a || "")), y = Buffer.from(String(b || ""));
  return x.length === y.length && x.length > 0 && timingSafeEqual(x, y);
}

// Xác minh người gọi bằng phiên đăng nhập Supabase, trả về hồ sơ (id, role...). null nếu không hợp lệ.
export async function caller(request) {
  const auth = request.headers.get("authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const u = await fetch(`${SB_URL()}/auth/v1/user`, { headers: { apikey: SB_ANON(), authorization: `Bearer ${token}` } });
  if (!u.ok) return null;
  const user = await u.json();
  const p = await fetch(`${SB_URL()}/rest/v1/profiles?id=eq.${encodeURIComponent(user.id)}&select=id,username,name,role`, {
    headers: { apikey: SB_ANON(), authorization: `Bearer ${token}` },
  });
  if (!p.ok) return null;
  const rows = await p.json();
  return rows[0] || null;
}

// Gọi Supabase bằng khoá quản trị (chỉ dùng trên máy chủ).
export async function admin(path, init = {}) {
  const r = await fetch(`${SB_URL()}${path}`, {
    ...init,
    headers: { apikey: SB_SERVICE(), ...(SB_SERVICE().startsWith("sb_") ? {} : { authorization: `Bearer ${SB_SERVICE()}` }), "content-type": "application/json", ...(init.headers || {}) },
  });
  const text = await r.text();
  let body = null; try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { ok: r.ok, status: r.status, body };
}

export const normUser = (s) => String(s || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
