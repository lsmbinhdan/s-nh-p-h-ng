// Quản lý danh sách cửa hàng Pancake (mỗi page Facebook là một cửa hàng POS). Chỉ chủ app dùng được.
// Khoá API lưu trong Supabase ở bảng chỉ máy chủ đọc được, không bao giờ trả về trình duyệt.
import { json, fail, caller, admin, SB_SERVICE } from "./_lib.js";

export async function listShops() {
  const r = await admin("/rest/v1/pancake_shops?select=id,name,api_key&order=created_at.asc");
  return Array.isArray(r.body) ? r.body : [];
}

async function testShop(id, key) {
  const u = new URL(`https://pos.pages.fm/api/v1/shops/${encodeURIComponent(id)}/orders`);
  u.search = new URLSearchParams({ api_key: key, page_size: "1", page_number: "1" });
  const r = await fetch(u).catch(() => null);
  if (!r) return { error: "Không kết nối được Pancake" };
  if (!r.ok) return { error: `Pancake báo lỗi ${r.status}: mã cửa hàng hoặc khoá API chưa đúng` };
  const j = await r.json().catch(() => ({}));
  const o = Array.isArray(j.data) ? j.data[0] : null;
  return { ok: true, guess: o?.page?.name || o?.shop?.name || "" };
}

export async function GET(request) {
  const me = await caller(request);
  if (!me || me.role !== "owner") return fail("Chỉ chủ app xem được", 403);
  return json({ shops: (await listShops()).map((s) => ({ id: s.id, name: s.name })) });
}

export async function POST(request) {
  if (!SB_SERVICE()) return fail("Máy chủ chưa có SUPABASE_SERVICE_ROLE_KEY", 500);
  const me = await caller(request);
  if (!me || me.role !== "owner") return fail("Chỉ chủ app làm được việc này", 403);
  let b; try { b = await request.json(); } catch { return fail("Dữ liệu không hợp lệ"); }
  const id = String(b.id || "").trim();
  if (!/^\d{3,20}$/.test(id)) return fail("Mã cửa hàng là dãy số sau /shop/ trên thanh địa chỉ Pancake");
  if (b.action === "delete") {
    const r = await admin(`/rest/v1/pancake_shops?id=eq.${id}`, { method: "DELETE" });
    return r.ok ? json({ ok: true }) : fail("Không xoá được");
  }
  if (b.action === "add") {
    const key = String(b.key || "").trim();
    if (key.length < 10) return fail("Dán khoá API của cửa hàng này");
    const t = await testShop(id, key);
    if (t.error) return fail(t.error);
    const name = String(b.name || "").trim() || t.guess || "Cửa hàng " + id;
    const r = await admin("/rest/v1/pancake_shops", { method: "POST", headers: { prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ id, name, api_key: key }) });
    return r.ok ? json({ ok: true, name }) : fail("Không lưu được: " + (r.body?.message || r.status));
  }
  return fail("Không rõ việc cần làm");
}
