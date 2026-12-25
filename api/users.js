// Quản lý tài khoản. Lần đầu (chưa có ai): ai mở app cũng tạo được tài khoản chủ app.
// Sau đó chỉ chủ app tạo, đặt lại mật khẩu, đổi quyền, xoá tài khoản.
import { json, fail, caller, admin, toEmail, normUser, SB_SERVICE } from "./_lib.js";

const ROLES = ["owner", "manager", "staff"];

async function countProfiles() {
  const r = await admin("/rest/v1/profiles?select=id", { headers: { prefer: "count=exact", range: "0-0" } });
  return Array.isArray(r.body) ? r.body.length : 0;
}

async function createUser({ username, name, password, role }) {
  const u = normUser(username);
  if (!u || u.length < 2) return fail("Tên đăng nhập chỉ dùng chữ không dấu, số, dấu chấm, gạch ngang; ít nhất 2 ký tự");
  if (!name || !String(name).trim()) return fail("Nhập tên hiển thị");
  if (!password || String(password).length < 6) return fail("Mật khẩu cần ít nhất 6 ký tự");
  if (!ROLES.includes(role)) return fail("Quyền không hợp lệ");
  const exists = await admin(`/rest/v1/profiles?username=eq.${encodeURIComponent(u)}&select=id`);
  if (Array.isArray(exists.body) && exists.body.length) return fail("Tên đăng nhập này đã có người dùng");
  const c = await admin("/auth/v1/admin/users", { method: "POST", body: JSON.stringify({ email: toEmail(u), password: String(password), email_confirm: true }) });
  if (!c.ok) return fail("Không tạo được tài khoản: " + (c.body?.msg || c.body?.message || c.status), 400);
  const id = c.body.id;
  const p = await admin("/rest/v1/profiles", { method: "POST", headers: { prefer: "return=minimal" }, body: JSON.stringify({ id, username: u, name: String(name).trim(), role }) });
  if (!p.ok) { await admin(`/auth/v1/admin/users/${id}`, { method: "DELETE" }); return fail("Không lưu được hồ sơ tài khoản: " + (p.body?.message || p.body?.msg || p.status)); }
  return json({ ok: true, id, username: u });
}

export async function POST(request) {
  if (!SB_SERVICE()) return fail("Máy chủ chưa có SUPABASE_SERVICE_ROLE_KEY (xem hướng dẫn bước 4)", 500);
  let body; try { body = await request.json(); } catch { return fail("Dữ liệu gửi lên không hợp lệ"); }
  const action = body.action;

  if (action === "setup") {
    if ((await countProfiles()) > 0) return fail("App đã có chủ, hãy đăng nhập", 403);
    return createUser({ ...body, role: "owner" });
  }

  const me = await caller(request);
  if (!me) return fail("Bạn cần đăng nhập lại", 401);
  if (me.role !== "owner") return fail("Chỉ chủ app làm được việc này", 403);

  if (action === "create") return createUser(body);

  const id = String(body.id || "");
  if (!/^[0-9a-f-]{36}$/.test(id)) return fail("Thiếu tài khoản");
  if (id === me.id && action !== "reset") return fail("Không đổi quyền hay xoá chính bạn được");
  const owners = await admin("/rest/v1/profiles?role=eq.owner&select=id");
  const ownerIds = (owners.body || []).map((x) => x.id);

  if (action === "reset") {
    if (!body.password || String(body.password).length < 6) return fail("Mật khẩu cần ít nhất 6 ký tự");
    const r = await admin(`/auth/v1/admin/users/${id}`, { method: "PUT", body: JSON.stringify({ password: String(body.password) }) });
    return r.ok ? json({ ok: true }) : fail("Không đặt lại được mật khẩu");
  }
  if (action === "role") {
    if (!ROLES.includes(body.role)) return fail("Quyền không hợp lệ");
    if (ownerIds.includes(id) && body.role !== "owner" && ownerIds.length <= 1) return fail("Cần ít nhất một chủ app");
    const r = await admin(`/rest/v1/profiles?id=eq.${id}`, { method: "PATCH", headers: { prefer: "return=minimal" }, body: JSON.stringify({ role: body.role }) });
    return r.ok ? json({ ok: true }) : fail("Không đổi được quyền");
  }
  if (action === "delete") {
    if (ownerIds.includes(id) && ownerIds.length <= 1) return fail("Cần ít nhất một chủ app");
    const r = await admin(`/auth/v1/admin/users/${id}`, { method: "DELETE" });
    return r.ok ? json({ ok: true }) : fail("Không xoá được tài khoản");
  }
  return fail("Không rõ việc cần làm");
}

// Cho trang đăng nhập biết app đã có chủ chưa
export async function GET() {
  if (!SB_SERVICE()) return json({ ready: false, hasOwner: false });
  return json({ ready: true, hasOwner: (await countProfiles()) > 0 });
}
