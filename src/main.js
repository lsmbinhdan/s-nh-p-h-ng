import "./style.css";
import { sb, configured, toEmail, loadAll, listen, insert, update, remove, api } from "./db.js";
import { pushLogin, pushLogout, pushState, enablePush, disablePush, isIOS, isStandalone } from "./push.js";

const S = { profiles: [], products: [], suppliers: [], imports: [], payments: [], receipts: [], notifs: [] };
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n || 0).toLocaleString("vi-VN");
const money = (n) => fmt(n) + " đ";
const parseNum = (v) => { const d = String(v || "").replace(/[^\d]/g, ""); return d ? parseInt(d, 10) : 0; };
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const addDays = (s, n) => { const d = new Date(s + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const fdate = (s) => (s ? s.split("-").reverse().join("/") : "");
const icon = (n, cls) => `<div class="ico ${cls || ""}"><svg class="i"><use href="#i-${n}"/></svg></div>`;
function toast(msg) { const t = $("toast"); t.textContent = msg; t.hidden = false; clearTimeout(toast._t); toast._t = setTimeout(() => (t.hidden = true), 2600); }
const errMsg = (err) => "Không lưu được" + (err && err.message ? ": " + err.message : "");
const normUser = (s) => String(s || "").trim().toLowerCase().replace(/[^a-z0-9._-]/g, "");
function setStatus(t) { $("status").textContent = t; }
function showErr(id, msg) { const e = $(id); e.textContent = msg; e.hidden = !msg; }

let me = null, curView = "tong-quan", bootAt = Date.now(), dataReady = false;
const role = () => (me ? me.role : "");
const isOwner = () => role() === "owner";
const canManage = () => role() === "owner" || role() === "manager";
const ROLE_NAME = { owner: "Chủ app", manager: "Quản lý", staff: "Nhân viên" };

/* ---------- ghi số liệu ---------- */
async function add(t, data) { const row = await insert(t, { ...data, by: me.id }); upsertLocal(t, row); render(); return row.id; }
async function upd(t, id, data) { await update(t, id, data); const o = S[t].find((x) => x.id === id); if (o) Object.assign(o, data); render(); }
async function del(t, id) { await remove(t, id); S[t] = S[t].filter((x) => x.id !== id); render(); }
function upsertLocal(t, row) { const i = S[t].findIndex((x) => x.id === row.id); if (i >= 0) S[t][i] = { ...S[t][i], ...row }; else S[t].push(row); }
async function notify(type, title, body) { try { await add("notifs", { type, title, body }); } catch (e) { console.warn(e); } }

/* ---------- đăng nhập ---------- */
function showAuth(mode, sub) {
  $("auth").hidden = false; $("app").hidden = true; $("sheet").hidden = true;
  $("auth-sub").textContent = sub || "";
  $("login-form").hidden = mode !== "login"; $("setup-form").hidden = mode !== "setup"; $("wait-owner").hidden = true;
}
async function startAuth() {
  if (!configured) return showAuth("none", "App chưa được nối với Supabase. Làm theo hướng dẫn bước 1 và 3 trong README.");
  const { data } = await sb.auth.getSession();
  if (data.session) return enter(data.session.user.id);
  showAuth("none", "Đang tải…");
  try { const s = await fetch("/api/users").then((r) => r.json()); showAuth(s.hasOwner ? "login" : "setup", s.hasOwner ? "Đăng nhập bằng tài khoản chủ app cấp cho bạn" : "Thu chi, giá vốn, tồn kho, công nợ"); }
  catch { showAuth("login", "Đăng nhập bằng tài khoản chủ app cấp cho bạn"); }
}
async function enter(uid) {
  setStatus("Đang tải dữ liệu…");
  try { Object.assign(S, await loadAll()); } catch (e) { showAuth("login", "Không tải được dữ liệu: " + e.message); return; }
  me = S.profiles.find((p) => p.id === uid) || null;
  if (!me) { await sb.auth.signOut(); return showAuth("login", "Tài khoản này đã bị xoá hoặc chưa được cấp quyền"); }
  dataReady = true; bootAt = Date.now();
  $("auth").hidden = true; $("app").hidden = false;
  setStatus("Đã lưu, đồng bộ");
  if (!enter._listening) { enter._listening = true; listen(onRealtime); }
  pushLogin(me.id, () => {});
  const tab = new URLSearchParams(location.search).get("tab") || location.hash.slice(1);
  show(tab || "tong-quan");
}
function onRealtime(t, ev, row, old) {
  if (!dataReady) return;
  if (ev === "DELETE") { const id = old && old.id; S[t] = S[t].filter((x) => x.id !== id); }
  else if (row) {
    upsertLocal(t, row);
    if (t === "notifs" && ev === "INSERT" && row.by !== me.id && (row.createdAt || 0) > bootAt - 5000) banner(row.title, row.body, row.type);
  }
  if (t === "profiles" && me) { me = S.profiles.find((p) => p.id === me.id) || null; if (!me) { logout("Tài khoản của bạn đã bị xoá"); return; } }
  render();
}
function banner(title, body, type) {
  const b = $("banner"); const k = NT[type] || ["bell", "blue"];
  b.innerHTML = `${icon(k[0], k[1])}<div><b>${esc(title)}</b><span>${esc(body)}</span></div>`; b.hidden = false;
  b.onclick = () => { b.hidden = true; show("thong-bao"); };
  clearTimeout(banner._t); banner._t = setTimeout(() => (b.hidden = true), 6000);
}
async function logout(msg) { await pushLogout(); await sb.auth.signOut(); me = null; dataReady = false; Object.keys(S).forEach((k) => (S[k] = [])); startAuth(); if (msg) toast(msg); }

$("login-form").addEventListener("submit", async (e) => {
  e.preventDefault(); showErr("li-err", "");
  const u = normUser($("li-user").value), p = $("li-pass").value;
  if (!u || !p) return showErr("li-err", "Nhập tên đăng nhập và mật khẩu");
  const btn = e.submitter; if (btn) btn.disabled = true;
  const { data, error } = await sb.auth.signInWithPassword({ email: toEmail(u), password: p });
  if (btn) btn.disabled = false;
  if (error) return showErr("li-err", "Sai tên đăng nhập hoặc mật khẩu");
  $("li-pass").value = ""; enter(data.user.id);
});
$("setup-form").addEventListener("submit", async (e) => {
  e.preventDefault(); showErr("su-err", "");
  const n = $("su-name").value.trim(), u = normUser($("su-user").value), p = $("su-pass").value;
  if (!n || !u) return showErr("su-err", "Nhập tên hiển thị và tên đăng nhập (chữ không dấu, số)");
  if (p.length < 6) return showErr("su-err", "Mật khẩu cần ít nhất 6 ký tự");
  if (p !== $("su-pass2").value) return showErr("su-err", "Hai mật khẩu không giống nhau");
  try {
    await api("/api/users", { method: "POST", body: { action: "setup", username: u, name: n, password: p } });
    const { data, error } = await sb.auth.signInWithPassword({ email: toEmail(u), password: p });
    if (error) throw error; enter(data.user.id); toast("Đã tạo tài khoản chủ app");
  } catch (err) { showErr("su-err", err.message); }
});

/* ---------- tài khoản (chủ app) ---------- */
$("acc-form").addEventListener("submit", async (e) => {
  e.preventDefault(); showErr("ac-err", ""); if (!isOwner()) return;
  const n = $("ac-name").value.trim(), u = normUser($("ac-user").value), p = $("ac-pass").value, r = $("ac-role").value;
  if (!n || !u) return showErr("ac-err", "Nhập tên hiển thị và tên đăng nhập (chữ không dấu, số)");
  if (p.length < 6) return showErr("ac-err", "Mật khẩu cần ít nhất 6 ký tự");
  try { await api("/api/users", { method: "POST", body: { action: "create", username: u, name: n, password: p, role: r } }); toast("Đã tạo tài khoản " + u); ["ac-name", "ac-user", "ac-pass"].forEach((i) => ($(i).value = "")); try { S.profiles = (await loadAll()).profiles; } catch {} render(); }
  catch (err) { showErr("ac-err", err.message); }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-acc]"); if (!b || !isOwner()) return;
  const id = b.dataset.id, act = b.dataset.acc, a = S.profiles.find((x) => x.id === id); if (!a) return;
  try {
    if (act === "reset") { const box = $("rs-" + id); box.hidden = !box.hidden; if (!box.hidden) box.querySelector("input").focus(); return; }
    if (act === "resetsave") { const pw = $("rs-" + id).querySelector("input").value; await api("/api/users", { method: "POST", body: { action: "reset", id, password: pw } }); toast("Đã đặt mật khẩu mới cho " + a.username); $("rs-" + id).hidden = true; return; }
    if (act === "role") { const sel = $("rl-" + id); await api("/api/users", { method: "POST", body: { action: "role", id, role: sel.value } }); toast("Đã đổi quyền " + a.username); return; }
    if (act === "delete") {
      if (!b.classList.contains("armed")) { b.classList.add("armed"); b.textContent = "Bấm lần nữa để xoá"; setTimeout(() => { b.classList.remove("armed"); b.textContent = "Xoá tài khoản"; }, 3000); return; }
      await api("/api/users", { method: "POST", body: { action: "delete", id } }); S.profiles = S.profiles.filter((x) => x.id !== id); render(); toast("Đã xoá tài khoản");
    }
  } catch (err) { toast(err.message); }
});

/* ---------- hồ sơ của tôi ---------- */
$("me-btn").onclick = () => { $("sheet").hidden = false; renderSheet(); refreshPush(); };
$("sh-close").onclick = () => ($("sheet").hidden = true);
$("sheet").addEventListener("click", (e) => { if (e.target.id === "sheet") $("sheet").hidden = true; });
$("sh-logout").onclick = () => logout("Đã đăng xuất");
$("sh-accounts").onclick = () => { $("sheet").hidden = true; show("tai-khoan"); };
$("sh-savename").onclick = async () => { const n = $("sh-newname").value.trim(); if (!n) return toast("Nhập tên hiển thị"); try { await upd("profiles", me.id, { name: n }); toast("Đã lưu tên"); } catch (err) { toast(errMsg(err)); } };
$("sh-noav").onclick = async () => { try { await upd("profiles", me.id, { avatar: "" }); toast("Đã bỏ ảnh"); } catch (err) { toast(errMsg(err)); } };
$("sh-file").addEventListener("change", (e) => {
  const f = e.target.files && e.target.files[0]; e.target.value = ""; if (!f) return;
  if (!/^image\//.test(f.type)) return toast("Chọn một tệp ảnh");
  const url = URL.createObjectURL(f); const img = new Image();
  img.onload = async () => {
    const N = 192, c = document.createElement("canvas"); c.width = c.height = N; const x = c.getContext("2d");
    const s = Math.min(img.width, img.height); x.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, N, N); URL.revokeObjectURL(url);
    try { await upd("profiles", me.id, { avatar: c.toDataURL("image/jpeg", 0.82) }); toast("Đã đổi ảnh đại diện"); } catch (err) { toast(errMsg(err)); }
  };
  img.onerror = () => { URL.revokeObjectURL(url); toast("Không đọc được ảnh này"); }; img.src = url;
});
$("sh-savepw").onclick = async () => {
  showErr("sh-err", ""); const o = $("sh-old").value, n = $("sh-new").value;
  if (n.length < 6) return showErr("sh-err", "Mật khẩu mới cần ít nhất 6 ký tự");
  const chk = await sb.auth.signInWithPassword({ email: toEmail(me.username), password: o });
  if (chk.error) return showErr("sh-err", "Mật khẩu hiện tại không đúng");
  const { error } = await sb.auth.updateUser({ password: n });
  if (error) return showErr("sh-err", "Không đổi được: " + error.message);
  $("sh-old").value = ""; $("sh-new").value = ""; toast("Đã đổi mật khẩu");
};
const PUSH_TEXT = { on: "Đang bật trên máy này.", off: "Chưa bật trên máy này.", denied: "Bạn đã chặn thông báo. Mở cài đặt trình duyệt để cho phép lại.", "ios-install": "Cần thêm app vào màn hình chính trước.", unsupported: "Trình duyệt này không hỗ trợ thông báo đẩy.", "off-config": "Chủ app chưa cài OneSignal (bước 5 trong hướng dẫn)." };
async function refreshPush() {
  const st = await pushState(); $("push-state").textContent = PUSH_TEXT[st] || st;
  $("ios-hint").hidden = !(isIOS && !isStandalone);
  const btn = $("push-btn"); btn.hidden = !["on", "off"].includes(st); btn.textContent = st === "on" ? "Tắt thông báo trên máy này" : "Bật thông báo trên máy này"; btn.dataset.state = st;
}
$("push-btn").onclick = async () => {
  const st = $("push-btn").dataset.state === "on" ? await disablePush() : await enablePush();
  if (st === "on") { await pushLogin(me.id, () => {}); toast("Đã bật thông báo"); }
  refreshPush();
};
function renderSheet() {
  if (!me) return;
  $("sh-av").innerHTML = avatarHTML(me, "lg"); $("sh-name").textContent = me.name;
  $("sh-role").textContent = ROLE_NAME[me.role]; $("sh-user").textContent = "@" + me.username;
  if (document.activeElement !== $("sh-newname")) $("sh-newname").value = me.name;
  $("sh-accounts").hidden = !isOwner(); $("sh-noav").hidden = !me.avatar;
}
const PALETTE = ["#10a37f", "#2f5fd0", "#d9822b", "#8a4fd1", "#d64576", "#1b85a3", "#5c9e1f"];
function avatarHTML(a, size) {
  const cls = "av" + (size ? " " + size : "");
  if (a && a.avatar && /^data:image\/(jpeg|png|webp);base64,/.test(a.avatar)) return `<img class="${cls}" src="${esc(a.avatar)}" alt="">`;
  const n = (a && a.name) || "?"; let h = 0; for (const ch of n) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const ini = n.trim().split(/\s+/).slice(-1)[0].charAt(0).toUpperCase() || "?";
  return `<span class="${cls}" style="background:${PALETTE[h % PALETTE.length]}">${esc(ini)}</span>`;
}
const accName = (id) => { const a = S.profiles.find((x) => x.id === id); return a ? a.name : ""; };

/* ---------- tính toán ---------- */
const lineGoods = (l) => (l.qty || 0) * (l.price || 0);
function impTotals(im) {
  const lines = im.lines || [];
  const qty = lines.reduce((a, l) => a + (l.qty || 0), 0), goods = lines.reduce((a, l) => a + lineGoods(l), 0);
  const extra = (im.freight || 0) + (im.extra || 0), perUnit = qty ? extra / qty : 0;
  return { qty, goods, extra, perUnit, total: goods + extra };
}
function compute() {
  const P = {}; S.products.forEach((p) => (P[p.id] = { qty: 0, goods: 0, cost: 0 }));
  S.imports.forEach((im) => { const t = impTotals(im); (im.lines || []).forEach((l) => { const p = P[l.productId] || (P[l.productId] = { qty: 0, goods: 0, cost: 0 }); p.qty += l.qty || 0; p.goods += lineGoods(l); p.cost += lineGoods(l) + t.perUnit * (l.qty || 0); }); });
  const D = {}; S.suppliers.forEach((s) => (D[s.id] = { owed: s.openingDebt || 0, paid: 0 }));
  S.imports.forEach((im) => { const k = im.supplierId || "__none"; const d = D[k] || (D[k] = { owed: 0, paid: 0 }); d.owed += impTotals(im).goods; d.paid += im.paidNow || 0; });
  S.payments.forEach((py) => { const d = D[py.supplierId] || (D[py.supplierId] = { owed: 0, paid: 0 }); d.paid += py.amount || 0; });
  return { P, D };
}
const pname = (id) => { const p = S.products.find((x) => x.id === id); return p ? p.name : "(sản phẩm đã xoá)"; };
const sname = (id) => { const s = S.suppliers.find((x) => x.id === id); return s ? s.name : "(không rõ NPP)"; };
const byName = (a, b) => String(a.name).localeCompare(String(b.name), "vi");
const byDateDesc = (a, b) => (b.date || "").localeCompare(a.date || "") || (b.createdAt || 0) - (a.createdAt || 0);
const byLine = (r) => { const n = accName(r.by); return n ? " · ghi bởi " + esc(n) : ""; };
const delBtn = (t, id) => (canManage() ? `<button class="del" data-del="${t}" data-id="${esc(id)}">Xoá</button>` : "");
const NT = { import: ["truck", ""], pay: ["debt", "blue"], cash: ["cash", ""], low: ["low", "bad"] };
const isLow = (p) => typeof p.stock === "number" && (p.minStock || 0) > 0 && p.stock <= p.minStock;
async function checkLow(pid, wasLow) { const p = S.products.find((x) => x.id === pid); if (p && isLow(p) && !wasLow) await notify("low", "⚠️ " + p.name + " sắp hết", `Còn ${fmt(p.stock)} lọ (mức báo ${fmt(p.minStock)} lọ). Cần nhập thêm.`); }
const timeAgo = (t) => { const m = Math.round((Date.now() - (t || 0)) / 60000); if (m < 1) return "vừa xong"; if (m < 60) return m + " phút trước"; const h = Math.round(m / 60); if (h < 24) return h + " giờ trước"; return new Date(t).toLocaleDateString("vi-VN"); };

/* ---------- hiển thị ---------- */
const TITLES = { "tong-quan": "Tổng quan", "nhap-hang": "Nhập hàng", thu: "Tiền app trả về", "cong-no": "Công nợ NPP", "san-pham": "Sản phẩm", "tai-khoan": "Quản lý tài khoản", "thong-bao": "Thông báo", "don-qc": "Đơn hàng & quảng cáo" };
function render() {
  if (!me || !dataReady) return;
  $("me-av").innerHTML = avatarHTML(me); $("me-name").textContent = me.name;
  $("greet-h").textContent = curView === "tong-quan" ? "Chào " + me.name : TITLES[curView];
  $("greet-p").textContent = curView === "tong-quan" ? new Date().toLocaleDateString("vi-VN", { weekday: "long", day: "numeric", month: "numeric", year: "numeric" }) : "Sổ Nhập Hàng";
  $("nav-stats").hidden = !canManage(); const bar = document.querySelector("nav.tabs .bar"); bar.style.setProperty("--tabs", canManage() ? 6 : 5); bar.classList.toggle("six", canManage());
  if (!$("sheet").hidden) renderSheet();
  if ((curView === "tai-khoan" && !isOwner()) || (curView === "don-qc" && !canManage())) return show("tong-quan");
  const C = compute();
  let sq = 0, sg = 0, sc = 0; Object.values(C.P).forEach((p) => { sq += p.qty; sg += p.goods; sc += p.cost; });
  $("k-stockval").textContent = money(sg); $("k-stockqty").textContent = fmt(sq) + " lọ · tính cả cước + phát sinh là " + money(sc);
  let owed = 0, paid = 0; Object.values(C.D).forEach((d) => { owed += d.owed; paid += d.paid; }); const debt = owed - paid;
  $("k-debt").textContent = money(debt); $("k-paid").textContent = money(paid); $("k-paid-s").textContent = (S.payments.length + S.imports.filter((i) => i.paidNow > 0).length) + " lần";
  const inc = S.receipts.reduce((a, r) => a + (r.amount || 0), 0);
  $("k-income").textContent = money(inc); $("k-income-s").textContent = S.receipts.length + " lần nhận";
  const left = inc - paid, after = left - debt;
  const le = $("k-left"); le.textContent = money(left); le.className = "big " + (left < 0 ? "neg" : "");
  const v = $("ov-verdict"), ok = debt <= 0 || after >= 0; v.className = "verdict" + (ok ? "" : " bad");
  v.innerHTML = `<svg class="i"><use href="#i-${ok ? "check" : "alert"}"/></svg><span>${debt <= 0 ? "Không còn nợ NPP." : after >= 0 ? "Đủ trả hết nợ NPP. Trả xong còn " + money(after) + "." : "Chưa đủ trả hết nợ NPP. Còn thiếu " + money(-after) + "."}</span>`;
  $("getting-started").hidden = !!(S.products.length && S.imports.length);
  const prods = S.products.slice().sort(byName);
  $("ov-stock").innerHTML = prods.length ? prods.map((p) => { const c = C.P[p.id] || { qty: 0, goods: 0, cost: 0 };
    return `<tr><td>${esc(p.name)}${isLow(p) ? ` <span class="pill bad">sắp hết</span>` : ""}</td><td class="r">${fmt(c.qty)}</td><td class="r">${c.qty > 0 ? fmt(c.cost / c.qty) : "–"}</td><td class="r">${fmt(c.goods)}</td></tr>`; }).join("")
    + `<tr class="total"><td>Tổng</td><td class="r">${fmt(sq)}</td><td></td><td class="r">${fmt(sg)}</td></tr>` : `<tr><td colspan="4" class="empty">Chưa có sản phẩm. Thêm ở mục Nhập hàng hoặc Sản phẩm.</td></tr>`;
  fillSupSelect($("imp-sup"), true); fillSupSelect($("pay-sup"), false);
  document.querySelectorAll("select[data-prod]").forEach(fillProdSelect);
  updImpCalc();
  const imps = S.imports.slice().sort(byDateDesc);
  $("imp-list").innerHTML = imps.length ? imps.map((im) => { const t = impTotals(im), owe = t.goods - (im.paidNow || 0);
    return `<div class="item">${icon("truck")}<div class="body"><div class="h"><span class="t">${im.supplierId ? esc(sname(im.supplierId)) : "Chưa chọn NPP"}</span><span class="amt">${money(t.total)}</span></div>
    <div class="meta">${fdate(im.date)} · ${fmt(t.qty)} lọ${byLine(im)}</div>
    <div class="meta num">Hàng ${money(t.goods)} · cước ${money(im.freight)} · phát sinh ${money(im.extra)}${im.extraNote ? " (" + esc(im.extraNote) + ")" : ""}</div>
    <div class="acts">${im.paidNow ? `<span class="pill">đã trả ${money(im.paidNow)}</span>` : ""}${owe > 0 ? `<span class="pill bad">còn nợ ${money(owe)}</span>` : `<span class="pill">trả đủ</span>`}${im.note ? `<span class="meta">${esc(im.note)}</span>` : ""}</div>
    <details><summary>Giá vốn từng lọ</summary><div class="tbl"><table><thead><tr><th>Sản phẩm</th><th class="r">Lọ</th><th class="r">Giá nhập</th><th class="r">+ phân bổ</th><th class="r">Giá vốn/lọ</th></tr></thead><tbody>
    ${(im.lines || []).map((l) => `<tr><td>${esc(pname(l.productId))}</td><td class="r">${fmt(l.qty)}</td><td class="r">${fmt(l.price)}</td><td class="r">${fmt(t.perUnit)}</td><td class="r"><b>${fmt((l.price || 0) + t.perUnit)}</b></td></tr>`).join("")}
    </tbody></table></div></details>
    ${im.supplierId ? "" : `<label class="f">Chọn NPP cho lần nhập này<select data-assign="${esc(im.id)}"><option value="">Chọn NPP</option>${S.suppliers.slice().sort(byName).map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("")}</select></label>`}
    <div class="acts">${delBtn("imports", im.id)}</div></div></div>`; }).join("") : `<p class="empty">Chưa có lần nhập nào.</p>`;
  const rl = S.receipts.slice().sort(byDateDesc);
  $("rc-list").innerHTML = rl.length ? rl.map((r) => `<div class="item">${icon("cash")}<div class="body"><div class="h"><span class="t">${esc(r.source || "App giao hàng")}</span><span class="amt pos">+${money(r.amount)}</span></div>
    <div class="meta">${fdate(r.date)}${byLine(r)}${r.note ? " · " + esc(r.note) : ""}</div><div class="acts">${delBtn("receipts", r.id)}</div></div></div>`).join("") : `<p class="empty">Chưa có khoản thu nào.</p>`;
  const sups = S.suppliers.slice().sort(byName); let to = 0, tp = 0; const none = C.D["__none"];
  const noneRow = none ? ((to += none.owed), (tp += none.paid), `<tr><td>Chưa chọn NPP<div class="hint" style="font-size:12px">chọn NPP cho lần nhập ở mục Nhập hàng</div></td><td class="r">${fmt(none.owed)}</td><td class="r">${fmt(none.paid)}</td><td class="r neg"><b>${fmt(none.owed - none.paid)}</b></td></tr>`) : "";
  $("debt-table").innerHTML = sups.length || none ? noneRow + sups.map((s) => { const d = C.D[s.id] || { owed: 0, paid: 0 }; to += d.owed; tp += d.paid; const rem = d.owed - d.paid;
    return `<tr><td>${esc(s.name)}${s.phone ? `<div class="hint" style="font-size:12px">${esc(s.phone)}</div>` : ""}</td><td class="r">${fmt(d.owed)}</td><td class="r">${fmt(d.paid)}</td><td class="r ${rem > 0 ? "neg" : ""}"><b>${fmt(rem)}</b></td></tr>`; }).join("")
    + `<tr class="total"><td>Tổng</td><td class="r">${fmt(to)}</td><td class="r">${fmt(tp)}</td><td class="r">${fmt(to - tp)}</td></tr>` : `<tr><td colspan="4" class="empty">Chưa có NPP. Thêm bên dưới hoặc khi ghi lần nhập.</td></tr>`;
  const pl = S.payments.slice().sort(byDateDesc);
  $("pay-list").innerHTML = pl.length ? pl.map((p) => `<div class="item">${icon("debt", "blue")}<div class="body"><div class="h"><span class="t">${esc(sname(p.supplierId))}</span><span class="amt">−${money(p.amount)}</span></div>
    <div class="meta">${fdate(p.date)}${byLine(p)}${p.note ? " · " + esc(p.note) : ""}</div><div class="acts">${delBtn("payments", p.id)}</div></div></div>`).join("") : `<p class="empty">Chưa có lần thanh toán nào.</p>`;
  $("prod-sync-card").hidden = !canManage(); if (!canManage()) $("prod-add").open = true;
  const plist = $("prod-list");
  if (!plist.contains(document.activeElement)) plist.innerHTML = prods.length ? prods.map((p) => { const c = C.P[p.id] || { qty: 0, goods: 0, cost: 0 }; const low = isLow(p);
    return `<div class="item">${icon(low ? "low" : "tag", low ? "bad" : "warn")}<div class="body"><div class="h"><span class="t">${esc(p.name)}</span>${low ? `<span class="pill bad">sắp hết</span>` : typeof p.stock === "number" ? `<span class="pill">còn ${fmt(p.stock)} lọ</span>` : ""}</div>
    <div class="meta num">Đã nhập ${fmt(c.qty)} lọ · giá vốn ${c.qty > 0 ? money(c.cost / c.qty) : "–"}/lọ · tiền hàng ${money(c.goods)}</div>
    ${p.salePrice ? `<div class="meta num">Giá bán ${money(p.salePrice)}/lọ${c.qty > 0 ? ` · lãi gộp ${money(p.salePrice - c.cost / c.qty)}/lọ` : ""}</div>` : ""}
    <div class="stockrow"><label class="f">Giá bán/lọ<input inputmode="numeric" data-money id="pr-${esc(p.id)}" value="${p.salePrice ? fmt(p.salePrice) : ""}" placeholder="VD: 150.000"></label><label class="f">Tồn thực tế (lọ)<input inputmode="numeric" data-int id="st-${esc(p.id)}" value="${typeof p.stock === "number" ? fmt(p.stock) : ""}" placeholder="chưa kiểm"></label><label class="f">Báo khi còn ≤ (lọ)<input inputmode="numeric" data-int id="mn-${esc(p.id)}" value="${p.minStock ? fmt(p.minStock) : ""}" placeholder="VD: 20"></label><button class="btn sm" type="button" data-stock="${esc(p.id)}">Lưu</button></div>
    <div class="acts">${delBtn("products", p.id)}</div></div></div>`; }).join("") : `<p class="empty">Chưa có sản phẩm nào.</p>`;
  const lows = prods.filter(isLow);
  $("ov-low").hidden = !lows.length; $("ov-low").innerHTML = `<svg class="i"><use href="#i-low"/></svg><span>${lows.length} sản phẩm sắp hết: ${lows.map((p) => esc(p.name)).join(", ")}. Bấm để xem.</span>`;
  $("low-list").innerHTML = lows.length ? lows.map((p) => `<div class="item">${icon("low", "bad")}<div class="body"><div class="h"><span class="t">${esc(p.name)}</span><span class="amt neg">còn ${fmt(p.stock)} lọ</span></div><div class="meta">Mức báo: ${fmt(p.minStock)} lọ</div></div></div>`).join("") : `<p class="empty">Không có sản phẩm nào sắp hết.</p>`;
  const seen = me.seenAt || 0; const nts = S.notifs.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  const unread = nts.filter((n) => n.by !== me.id && (n.createdAt || 0) > seen).length + lows.length;
  $("bell-dot").hidden = !unread; $("bell-dot").textContent = unread > 99 ? "99+" : unread;
  $("nt-list").innerHTML = nts.length ? nts.slice(0, 100).map((n) => { const k = NT[n.type] || ["bell", "blue"], nu = n.by !== me.id && (n.createdAt || 0) > seen;
    return `<div class="item${nu ? " unread" : ""}">${icon(k[0], k[1])}<div class="body"><div class="t" style="font-weight:${nu ? 700 : 600}">${esc(n.title)}</div><div class="meta">${esc(n.body)}</div><div class="meta">${timeAgo(n.createdAt)}</div></div></div>`; }).join("") : `<p class="empty">Chưa có thông báo nào.</p>`;
  if (!isOwner()) $("acc-list").innerHTML = "";
  else {
    const order = { owner: 0, manager: 1, staff: 2 };
    $("acc-list").innerHTML = S.profiles.slice().sort((a, b) => order[a.role] - order[b.role] || byName(a, b)).map((a) => `<div class="item">${avatarHTML(a, "md")}<div class="body">
      <div class="h"><span class="t">${esc(a.name)}${a.id === me.id ? " (bạn)" : ""}</span><span class="pill ${a.role === "staff" ? "muted" : ""}">${ROLE_NAME[a.role]}</span></div>
      <div class="meta">Tên đăng nhập: <b>${esc(a.username)}</b></div>
      ${a.id === me.id ? "" : `<div class="stockrow"><label class="f">Quyền<select id="rl-${esc(a.id)}">${["staff", "manager", "owner"].map((r) => `<option value="${r}" ${a.role === r ? "selected" : ""}>${ROLE_NAME[r]}</option>`).join("")}</select></label><button class="btn sm" type="button" data-acc="role" data-id="${esc(a.id)}">Lưu quyền</button></div>
      <div class="acts"><button class="del" type="button" data-acc="reset" data-id="${esc(a.id)}">Đặt lại mật khẩu</button><button class="del" type="button" data-acc="delete" data-id="${esc(a.id)}">Xoá tài khoản</button></div>
      <div class="newprod" id="rs-${esc(a.id)}" hidden><input type="text" placeholder="Mật khẩu mới (ít nhất 6 ký tự)" autocomplete="off"><button class="btn sm" type="button" data-acc="resetsave" data-id="${esc(a.id)}">Lưu</button></div>`}
      </div></div>`).join("");
  }
  if (curView === "don-qc" && lastStats) renderPL();
}
function fillSupSelect(sel, withNew) {
  const sups = S.suppliers.slice().sort(byName); const want = sel.dataset.want || sel.value;
  sel.innerHTML = (sups.length ? "" : `<option value="">Chưa có NPP</option>`) + sups.map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join("") + (withNew ? `<option value="__new">+ Thêm NPP mới…</option>` : "");
  if (want && [...sel.options].some((o) => o.value === want)) { sel.value = want; delete sel.dataset.want; } else if (sel.value === "__new") sel.value = sups.length ? sups[0].id : "";
}
function fillProdSelect(sel) {
  const cur = sel.value || sel.dataset.want || ""; const ps = S.products.slice().sort(byName);
  sel.innerHTML = `<option value="">${ps.length ? "Chọn sản phẩm" : "Chưa có sản phẩm"}</option>` + ps.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("") + `<option value="__new">+ Thêm sản phẩm mới…</option>`;
  if (cur && [...sel.options].some((o) => o.value === cur)) { sel.value = cur; delete sel.dataset.want; }
}

/* ---------- dòng hàng nhập ---------- */
function addLine(box) {
  const d = document.createElement("div"); d.className = "line";
  d.innerHTML = `<select data-prod aria-label="Sản phẩm"></select><input inputmode="numeric" data-int placeholder="Số lọ" aria-label="Số lọ"><input inputmode="numeric" data-money placeholder="Giá nhập/lọ" aria-label="Giá nhập mỗi lọ"><button type="button" class="x" aria-label="Bỏ dòng">×</button>`;
  box.appendChild(d); fillProdSelect(d.querySelector("select")); d.querySelector(".x").onclick = () => { d.remove(); updImpCalc(); }; return d;
}
const readLines = (box) => [...box.querySelectorAll(".line")].map((r) => { const i = r.querySelectorAll("input"); return { productId: r.querySelector("select").value, qty: parseNum(i[0].value), price: parseNum(i[1].value) }; }).filter((l) => l.productId && l.productId !== "__new" && l.qty > 0);
function updImpCalc() {
  const lines = readLines($("imp-lines")); const t = impTotals({ lines, freight: parseNum($("imp-freight").value), extra: parseNum($("imp-extra").value) });
  $("imp-calc").innerHTML = `<div><span>Tổng số lọ</span><b>${fmt(t.qty)} lọ</b></div><div><span>Tiền hàng</span><b>${money(t.goods)}</b></div><div><span>Cước + phát sinh</span><b>${money(t.extra)}</b></div><div><span>Phân bổ mỗi lọ</span><b>${money(t.perUnit)}</b></div>
  ${lines.map((l) => `<div><span>Giá vốn/lọ · ${esc(pname(l.productId))}</span><b>${money(l.price + t.perUnit)}</b></div>`).join("")}<div><span><b>Tổng chi lần này</b></span><b>${money(t.total)}</b></div>${(() => { const paid = Math.min(parseNum($("imp-paid").value), t.goods); return `<div><span>Đã thanh toán NPP</span><b>${money(paid)}</b></div><div><span><b>Còn nợ NPP (vào Công nợ)</b></span><b class="${t.goods - paid > 0 ? "neg" : ""}">${money(t.goods - paid)}</b></div>`; })()}`;
}
$("imp-paidall").onclick = () => { const t = impTotals({ lines: readLines($("imp-lines")), freight: 0, extra: 0 }); $("imp-paid").value = t.goods ? fmt(t.goods) : ""; updImpCalc(); };

/* ---------- sự kiện ---------- */
document.addEventListener("input", (e) => { const el = e.target; if (el.matches("[data-money],[data-int]")) { const n = parseNum(el.value); el.value = el.value.trim() === "" ? "" : fmt(n); } if (el.closest("#imp-form")) updImpCalc(); });
function lastPrice(pid) { let best = null; S.imports.forEach((im) => (im.lines || []).forEach((l) => { if (l.productId === pid && (!best || (im.date || "") >= best.d)) best = { d: im.date || "", p: l.price }; })); return best ? best.p : 0; }
let newProdTarget = null;
document.addEventListener("change", async (e) => {
  const t = e.target;
  const a = t.closest && t.closest("select[data-assign]");
  if (a && a.value) { try { await upd("imports", a.dataset.assign, { supplierId: a.value }); toast("Đã gán NPP"); } catch (err) { toast(errMsg(err)); } return; }
  if (t.matches("#imp-lines select[data-prod]")) {
    if (t.value === "__new") { t.value = ""; newProdTarget = t; $("imp-newprod").focus(); $("imp-quick").scrollIntoView({ block: "center" }); }
    else if (t.value) { const pr = t.closest(".line").querySelectorAll("input")[1]; const lp = lastPrice(t.value); if (pr && !pr.value && lp) pr.value = fmt(lp); }
  }
  if (t.id === "imp-sup" && t.value === "__new") { t.value = S.suppliers.length ? S.suppliers.slice().sort(byName)[0].id : ""; $("imp-newsup").focus(); $("imp-quick").scrollIntoView({ block: "center" }); }
  if (t.closest("#imp-form")) updImpCalc();
});
document.querySelectorAll("nav.tabs button").forEach((b) => (b.onclick = () => show(b.dataset.v)));
function show(v) {
  if (!$("v-" + v) || (v === "tai-khoan" && !isOwner()) || (v === "don-qc" && !canManage())) v = "tong-quan";
  curView = v;
  document.querySelectorAll("section.view").forEach((s) => (s.hidden = s.id !== "v-" + v));
  document.querySelectorAll("nav.tabs button").forEach((b) => b.setAttribute("aria-selected", b.dataset.v === v));
  history.replaceState(null, "", "/#" + v); window.scrollTo(0, 0); render();
  if (v === "thong-bao" && me) { const latest = S.notifs.reduce((m, n) => Math.max(m, n.createdAt || 0), 0); if (latest > (me.seenAt || 0)) upd("profiles", me.id, { seenAt: Date.now() }).catch(() => {}); }
  if (v === "don-qc" && !statsLoaded) { setRange("7"); loadStats(); }
  if (v === "don-qc") loadShops();
}
window.addEventListener("hashchange", () => me && show(location.hash.slice(1)));
$("bell").onclick = () => show("thong-bao");
$("ov-low").onclick = () => show("thong-bao");
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-stock]"); if (!b) return; const id = b.dataset.stock; const p = S.products.find((x) => x.id === id); if (!p) return;
  const sv = $("st-" + id).value.trim(), mv = $("mn-" + id).value.trim(), pv = $("pr-" + id).value.trim(), wasLow = isLow(p);
  try { b.blur(); await upd("products", id, { stock: sv === "" ? null : parseNum(sv), minStock: parseNum(mv), salePrice: parseNum(pv) }); toast("Đã lưu " + p.name); await checkLow(id, wasLow); } catch (err) { toast(errMsg(err)); }
});
document.addEventListener("click", async (e) => {
  const b = e.target.closest("button.del[data-del]"); if (!b || !canManage()) return;
  if (!b.classList.contains("armed")) { const old = b.textContent; b.classList.add("armed"); b.textContent = "Bấm lần nữa để xoá"; setTimeout(() => { b.classList.remove("armed"); b.textContent = old; }, 3000); return; }
  try { await del(b.dataset.del, b.dataset.id); toast("Đã xoá"); } catch (err) { toast("Không xoá được: " + err.message); }
});
$("imp-newsup-add").onclick = async () => {
  const n = $("imp-newsup").value.trim(); if (!n) { $("imp-newsup").focus(); return toast("Nhập tên NPP"); }
  if (S.suppliers.some((x) => String(x.name).toLowerCase() === n.toLowerCase())) return toast("NPP này đã có");
  try { const id = await add("suppliers", { name: n, phone: "", openingDebt: 0 }); $("imp-newsup").value = ""; toast("Đã thêm NPP " + n); const sel = $("imp-sup"); sel.dataset.want = id; fillSupSelect(sel, true); } catch (err) { toast(errMsg(err)); }
};
[["imp-newprod", "imp-newprod-add"], ["imp-newsup", "imp-newsup-add"]].forEach(([i, b]) => $(i).addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); $(b).click(); } }));
$("imp-addline").onclick = () => addLine($("imp-lines"));
$("imp-newprod-add").onclick = async () => {
  const n = $("imp-newprod").value.trim(); if (!n) { $("imp-newprod").focus(); return toast("Nhập tên sản phẩm"); }
  if (S.products.some((p) => p.name.toLowerCase() === n.toLowerCase())) return toast("Sản phẩm này đã có");
  try {
    const id = await add("products", { name: n, unit: "lọ", salePrice: 0 }); $("imp-newprod").value = ""; toast("Đã thêm " + n);
    const t = newProdTarget && newProdTarget.isConnected && !newProdTarget.value ? newProdTarget : null; newProdTarget = null;
    const sel = t || [...$("imp-lines").querySelectorAll("select")].find((s) => !s.value) || addLine($("imp-lines")).querySelector("select");
    sel.dataset.want = id; fillProdSelect(sel); updImpCalc(); const q = sel.closest(".line").querySelector("input"); if (q) q.focus();
  } catch (err) { toast(errMsg(err)); }
};
$("imp-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const lines = readLines($("imp-lines"));
  if (!lines.length) return toast("Thêm ít nhất một dòng hàng có số lọ");
  let sup = $("imp-sup").value; if (sup === "__new") sup = "";
  if (!sup) { $("imp-newsup").focus(); return toast("Chọn hoặc thêm NPP trước khi lưu"); }
  const rec = { date: $("imp-date").value || today(), supplierId: sup, lines, freight: parseNum($("imp-freight").value), extra: parseNum($("imp-extra").value), extraNote: $("imp-extranote").value.trim(), paidNow: 0, note: $("imp-note").value.trim() };
  rec.paidNow = Math.min(parseNum($("imp-paid").value), impTotals(rec).goods);
  try {
    await add("imports", rec); toast("Đã lưu lần nhập");
    const tt = impTotals(rec);
    await notify("import", `📦 ${me.name} vừa nhập hàng`, `${fmt(tt.qty)} lọ từ ${sname(sup)}: ${lines.map((l) => pname(l.productId) + " × " + fmt(l.qty)).join(", ")}. Tiền hàng ${money(tt.goods)}, cước + phát sinh ${money(tt.extra)}.`);
    for (const l of lines) { const p = S.products.find((x) => x.id === l.productId); if (p && typeof p.stock === "number") { try { await upd("products", p.id, { stock: p.stock + l.qty }); } catch {} } }
    ["imp-freight", "imp-extra", "imp-extranote", "imp-note", "imp-paid"].forEach((i) => ($(i).value = "")); $("imp-lines").innerHTML = ""; addLine($("imp-lines")); updImpCalc();
  } catch (err) { toast(errMsg(err)); }
});
$("rc-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const amt = parseNum($("rc-amt").value); if (!amt) return toast("Nhập số tiền nhận");
  const rec = { date: $("rc-date").value || today(), source: $("rc-src").value.trim(), amount: amt, note: $("rc-note").value.trim() };
  try { await add("receipts", rec); toast("Đã lưu khoản thu"); ["rc-amt", "rc-note"].forEach((i) => ($(i).value = "")); notify("cash", `💰 ${me.name} vừa ghi tiền về`, `${money(amt)}${rec.source ? " từ " + rec.source : ""}, ngày ${fdate(rec.date)}.`); } catch (err) { toast(errMsg(err)); }
});
$("pay-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const amt = parseNum($("pay-amt").value), sup = $("pay-sup").value;
  if (!sup) return toast("Chọn NPP"); if (!amt) return toast("Nhập số tiền");
  try { await add("payments", { date: $("pay-date").value || today(), supplierId: sup, amount: amt, note: $("pay-note").value.trim() }); toast("Đã ghi thanh toán"); $("pay-amt").value = ""; $("pay-note").value = ""; notify("pay", `🧾 ${me.name} vừa trả nợ NPP`, `${money(amt)} cho ${sname(sup)}.`); } catch (err) { toast(errMsg(err)); }
});
$("sup-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const n = $("sup-name").value.trim(); if (!n) return toast("Nhập tên NPP");
  try { await add("suppliers", { name: n, phone: $("sup-phone").value.trim(), openingDebt: parseNum($("sup-open").value) }); toast("Đã thêm NPP"); ["sup-name", "sup-phone", "sup-open"].forEach((i) => ($(i).value = "")); } catch (err) { toast(errMsg(err)); }
});
$("prod-form").addEventListener("submit", async (e) => {
  e.preventDefault(); const n = $("prod-name").value.trim(); if (!n) return toast("Nhập tên sản phẩm");
  if (S.products.some((p) => p.name.toLowerCase() === n.toLowerCase())) return toast("Sản phẩm này đã có");
  try { await add("products", { name: n, unit: "lọ", salePrice: parseNum($("prod-price").value) }); toast("Đã thêm sản phẩm"); $("prod-name").value = ""; $("prod-price").value = ""; } catch (err) { toast(errMsg(err)); }
});

/* ---------- Đơn hàng & quảng cáo ---------- */
let statsLoaded = false;
function setRange(r) {
  const t = today(); let f = t, to = t;
  if (r === "yesterday") { f = to = addDays(t, -1); } else if (r === "7") f = addDays(t, -6); else if (r === "30") f = addDays(t, -29); else if (r === "month") f = t.slice(0, 8) + "01";
  $("st-from").value = f; $("st-to").value = to;
  document.querySelectorAll("#st-chips button").forEach((b) => b.classList.toggle("on", b.dataset.range === r));
}
document.querySelectorAll("#st-chips button").forEach((b) => (b.onclick = () => { setRange(b.dataset.range); loadStats(); }));
$("st-load").onclick = () => { document.querySelectorAll("#st-chips button").forEach((b) => b.classList.remove("on")); loadStats(); };
async function loadStats() {
  const f = $("st-from").value, t = $("st-to").value; if (!f || !t || f > t) return toast("Chọn khoảng ngày hợp lệ");
  $("st-status").textContent = "Đang lấy số liệu từ Pancake và Facebook…"; $("st-load").disabled = true;
  try { const [d] = await Promise.all([api(`/api/stats?from=${f}&to=${t}`), loadItemMap().catch(() => {})]); statsLoaded = true; renderStats(d, f, t); $("st-status").textContent = `Số liệu từ ${fdate(f)} đến ${fdate(t)}, lấy lúc ${new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}.`; }
  catch (err) { $("st-status").textContent = err.message; }
  $("st-load").disabled = false;
}
async function loadShops() {
  $("shop-card").hidden = !isOwner(); if (!isOwner()) return;
  try {
    const { shops } = await api("/api/shops");
    $("shop-list").innerHTML = shops.length ? shops.map((s) => `<div class="item">${icon("tag", "")}<div class="body"><div class="h"><span class="t">${esc(s.name)}</span><button class="btn sm ghost" type="button" data-shop-del="${esc(s.id)}">Xoá</button></div><div class="meta">Mã cửa hàng ${esc(s.id)}</div></div></div>`).join("") : `<p class="empty">Chưa có cửa hàng nào. Thêm từng page ở dưới.</p>`;
  } catch (err) { $("shop-list").innerHTML = `<p class="err">${esc(err.message)}</p>`; }
}
$("shop-form").addEventListener("submit", async (e) => {
  e.preventDefault(); showErr("sp-err", "");
  const btn = e.target.querySelector("button"); btn.disabled = true; btn.textContent = "Đang kiểm tra khoá…";
  try {
    const r = await api("/api/shops", { method: "POST", body: { action: "add", id: $("sp-id").value.trim(), name: $("sp-name").value.trim(), key: $("sp-key").value.trim() } });
    toast("Đã thêm " + r.name); $("sp-id").value = ""; $("sp-name").value = ""; $("sp-key").value = ""; await loadShops(); statsLoaded = false; loadStats();
  } catch (err) { showErr("sp-err", err.message); }
  btn.disabled = false; btn.textContent = "Thêm cửa hàng";
});
$("shop-list").addEventListener("click", async (e) => {
  const b = e.target.closest("[data-shop-del]"); if (!b) return;
  if (!confirm("Bỏ cửa hàng này khỏi thống kê?")) return;
  try { await api("/api/shops", { method: "POST", body: { action: "delete", id: b.dataset.shopDel } }); await loadShops(); loadStats(); } catch (err) { toast(err.message); }
});
function renderStats(d, f, t) {
  lastStats = d; renderPL();
  const errs = [d.pancakeError && "Pancake: " + d.pancakeError, d.ads.error && "Facebook: " + d.ads.error].filter(Boolean);
  $("st-errors").hidden = !errs.length; $("st-errors").innerHTML = errs.map((x) => `<div>${esc(x)}</div>`).join("");
  $("st-body").hidden = false;
  const T = d.totals, A = d.ads; const cpo = T.valid && A.spend ? A.spend / T.valid : 0, roas = A.spend ? T.revenue / A.spend : 0;
  const tile = (cls, l, v, s) => `<div class="stat ${cls}"><span class="l">${l}</span><span class="v">${v}</span><span class="s">${s}</span></div>`;
  $("st-kpis").innerHTML = tile("g", "Đơn chốt", fmt(T.valid), `${fmt(T.orders)} đơn tạo · ${fmt(T.qty)} sản phẩm`)
    + tile("g", "Doanh thu", money(T.revenue), T.valid ? "TB " + money(T.revenue / T.valid) + "/đơn" : "chưa có đơn")
    + tile("", "Chi quảng cáo", money(A.spend), `${fmt(A.messages)} tin nhắn · ${fmt(A.clicks)} lượt bấm`)
    + tile("b", "Chi phí / đơn", cpo ? money(cpo) : "–", A.messages ? "giá/tin nhắn " + money(A.spend / A.messages) : "")
    + tile("b", "ROAS", roas ? roas.toFixed(2) + "x" : "–", "doanh thu ÷ chi quảng cáo")
    + tile("r", "Huỷ / hoàn", `${fmt(T.canceled)} / ${fmt(T.returned)}`, T.orders ? "tỷ lệ huỷ " + Math.round((T.canceled / T.orders) * 100) + "%" : "");
  // biểu đồ cột đôi theo ngày
  const days = d.daily, W = Math.max(320, days.length * 26 + 50), H = 180, pad = { l: 44, r: 6, t: 10, b: 24 };
  const max = Math.max(1, ...days.map((x) => Math.max(x.revenue, x.spend)));
  const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v))); return Math.ceil(v / p) * p; }; const top = nice(max);
  const y = (v) => pad.t + (H - pad.t - pad.b) * (1 - v / top); const bw = Math.min(10, ((W - pad.l - pad.r) / days.length - 4) / 2);
  const short = (v) => (v >= 1e6 ? (v / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "tr" : v >= 1e3 ? Math.round(v / 1e3) + "k" : String(v));
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}">`;
  [0, 0.5, 1].forEach((k) => { const v = top * k; svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${short(v)}</text>`; });
  const step = (W - pad.l - pad.r) / days.length, every = Math.ceil(days.length / 10);
  days.forEach((x, i) => { const cx = pad.l + step * i + step / 2;
    svg += `<rect x="${cx - bw - 1}" y="${y(x.revenue)}" width="${bw}" height="${y(0) - y(x.revenue)}" rx="2" fill="var(--accent)"><title>${fdate(x.day)}: doanh thu ${money(x.revenue)}, ${x.orders} đơn</title></rect>`;
    svg += `<rect x="${cx + 1}" y="${y(x.spend)}" width="${bw}" height="${y(0) - y(x.spend)}" rx="2" fill="var(--warn)"><title>${fdate(x.day)}: chi QC ${money(x.spend)}</title></rect>`;
    if (i % every === 0) svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${x.day.slice(8, 10)}/${x.day.slice(5, 7)}</text>`; });
  $("st-chart").innerHTML = svg + "</svg>";
  $("st-shops").innerHTML = (d.byShop || []).length ? d.byShop.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${fmt(s.valid)}</td><td class="r">${fmt(s.canceled)}</td><td class="r">${fmt(s.revenue)}</td><td class="r ${s.incomplete ? "neg" : ""}">${s.incomplete ? fmt(s.incomplete) : "đủ"}</td></tr>`).join("") : `<tr><td colspan="5" class="empty">Không có đơn trong khoảng này.</td></tr>`;
  $("st-staff").innerHTML = d.staff.length ? d.staff.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${fmt(s.valid)}</td><td class="r">${fmt(s.canceled)}</td><td class="r">${fmt(s.returned)}</td><td class="r">${fmt(s.revenue)}</td><td class="r ${s.incomplete ? "neg" : ""}">${s.incomplete ? fmt(s.incomplete) + " đơn" : "đủ"}${s.incomplete ? `<div class="hint" style="font-size:11px">${Object.entries(s.missingCount).map(([k, v]) => esc(k) + " " + v).join(", ")}</div>` : ""}</td></tr>`).join("") : `<tr><td colspan="6" class="empty">Không có đơn trong khoảng này.</td></tr>`;
  $("st-camps").innerHTML = A.campaigns.length ? A.campaigns.map((c) => `<tr><td>${esc(c.name)}</td><td class="r">${fmt(c.spend)}</td><td class="r">${fmt(c.messages)}</td><td class="r">${c.messages ? fmt(c.spend / c.messages) : "–"}</td><td class="r">${fmt(c.orders)}</td><td class="r">${fmt(c.revenue)}</td><td class="r">${c.spend && c.revenue ? (c.revenue / c.spend).toFixed(2) + "x" : "–"}</td></tr>`).join("") : `<tr><td colspan="7" class="empty">Không có chiến dịch chạy trong khoảng này.</td></tr>`;
  $("st-linkhint").textContent = A.campaigns.length ? `${fmt(A.linkedOrders)}/${fmt(T.valid)} đơn có gắn mã quảng cáo nên tính được đơn theo từng chiến dịch. Đơn không gắn mã chỉ tính vào tổng.` : "";
  const st = Object.entries(d.byStatus).sort((a, b) => b[1] - a[1]); const smax = Math.max(1, ...st.map((x) => x[1]));
  $("st-status-list").innerHTML = st.length ? st.map(([k, v]) => `<div class="sbar"><span>${esc(k)}</span><div class="track"><div class="fill" style="width:${(v / smax) * 100}%"></div></div><b class="num">${fmt(v)}</b></div>`).join("") : `<p class="empty">Không có đơn.</p>`;
  $("st-incomplete").innerHTML = d.incomplete.length ? d.incomplete.map((o) => `<div class="item">${icon("alert", "bad")}<div class="body"><div class="h"><span class="t">Đơn #${esc(o.id)}${o.customer ? " · " + esc(o.customer) : ""}</span>${o.shop ? `<span class="pill">${esc(o.shop)}</span>` : ""}<span class="pill muted">${esc(o.statusName)}</span></div><div class="meta">${fdate(o.day)} · ${esc(o.seller)} · thiếu: <b class="neg">${o.missing.map(esc).join(", ")}</b></div></div></div>`).join("") : `<p class="empty">Tất cả đơn đều đủ thông tin.</p>`;
}

/* ---------- khởi động ---------- */
["imp-date", "rc-date", "pay-date"].forEach((i) => ($(i).value = today()));
addLine($("imp-lines"));
if ("serviceWorker" in navigator && false) navigator.serviceWorker.register("/OneSignalSDKWorker.js").catch(() => {});
startAuth();

/* ---------- lãi lỗ quảng cáo ---------- */
var lastStats = null;
const normName = (x) => String(x || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();
var itemMap = {}, itemMapErr = "";
async function loadItemMap() {
  const { data, error } = await sb.from("item_map").select("*");
  itemMap = {}; itemMapErr = error ? error.message : "";
  (data || []).forEach((r) => (itemMap[r.name] = r));
}
// Đoán số lọ trong 1 sản phẩm bán trên Pancake từ tên: "Combo 3 kem", "Mua 2 tặng 1", "Kem x2", "Set 3 hũ"…
function guessJars(name) {
  const k = normName(name); let m, n = 1;
  if ((m = k.match(/mua (\d+) tang (\d+)/))) n = +m[1] + +m[2];
  else if ((m = k.match(/(?:combo|set|bo) (\d+)/))) n = +m[1];
  else if ((m = k.match(/(\d+) (?:lo|hu|hop|chai|tuyp|cai|goi|sp|san pham)\b/))) n = +m[1];
  else if ((m = k.match(/\bx ?(\d+)\b/))) n = +m[1];
  return n >= 1 && n <= 50 ? n : 1;
}
function costTable() {
  const C = compute(); let q = 0, c = 0;
  const all = S.products.map((p) => { const x = C.P[p.id] || { qty: 0, cost: 0 }; q += x.qty; c += x.cost; return { id: p.id, name: p.name, key: normName(p.name), unit: x.qty > 0 ? x.cost / x.qty : 0 }; });
  const list = all.filter((p) => p.key && p.unit > 0);
  const avg = q > 0 ? c / q : 0;
  const cache = {};
  const match = (name) => {
    if (cache[name]) return cache[name];
    const mp = itemMap[name]; let prod = null;
    if (mp && mp.product_id && mp.product_id !== "__avg") prod = all.find((p) => p.id === mp.product_id) || null;
    else if (!mp) { const k = normName(name); list.forEach((p) => { if ((k.includes(p.key) || p.key.includes(k)) && (!prod || p.key.length > prod.key.length)) prod = p; }); }
    const jars = mp ? Math.max(1, mp.jars || 1) : guessJars(name);
    const jarUnit = prod && prod.unit > 0 ? prod.unit : avg;
    return (cache[name] = { unit: jarUnit * jars, jarUnit, jars, label: prod ? prod.name : "", productId: prod ? prod.id : mp && mp.product_id === "__avg" ? "__avg" : "", saved: !!mp, noCost: !!prod && !(prod.unit > 0) });
  };
  const costOf = (items) => Object.entries(items || {}).reduce((s, [n, qty]) => s + match(n).unit * qty, 0);
  const jarsOf = (items) => Object.entries(items || {}).reduce((s, [n, qty]) => s + match(n).jars * qty, 0);
  return { match, costOf, jarsOf, avg, all };
}
const plExtra = () => parseNum($("pl-extra").value);
$("pl-extra").value = localStorage.getItem("snh-pl-extra") || "";
$("pl-extra").addEventListener("input", () => { localStorage.setItem("snh-pl-extra", $("pl-extra").value); renderPL(); });
function renderPL() {
  const d = lastStats; if (!d) return;
  const T = d.totals, A = d.ads, K = costTable(), extraPer = plExtra();
  const cogs = (d.products || []).reduce((s, p) => s + K.match(p.name).unit * p.qty, 0);
  const jarsSold = (d.products || []).reduce((s, p) => s + K.match(p.name).jars * p.qty, 0);
  const sent = (T.netOrders || 0) + (T.returned || 0), extra = extraPer * sent;
  const rev = T.netRevenue || 0, profit = rev - cogs - A.spend - extra, margin = rev ? profit / rev : 0;
  const tile = (cls, l, v, s, neg) => `<div class="stat ${cls}"><span class="l">${l}</span><span class="v ${neg ? "neg" : ""}">${v}</span><span class="s">${s}</span></div>`;
  $("pl-kpis").innerHTML = tile(profit >= 0 ? "g" : "r", profit >= 0 ? "Lãi" : "Lỗ", money(profit), rev ? "biên lãi " + (margin * 100).toFixed(1) + "%" : "chưa có doanh thu", profit < 0)
    + tile("", "Doanh thu thực", money(rev), `${fmt(T.netOrders)} đơn không huỷ/hoàn · hoàn mất ${money(T.returnedRevenue)}`)
    + tile("", "Giá vốn hàng bán", money(cogs), `${fmt(jarsSold)} lọ · TB ${jarsSold ? money(cogs / jarsSold) : "–"}/lọ`)
    + tile("b", "Chi quảng cáo", money(A.spend), rev ? Math.round((A.spend / rev) * 100) + "% doanh thu" : "")
    + tile("b", "Chi phí khác", money(extra), `${fmt(sent)} đơn × ${money(extraPer)}`)
    + tile(profit >= 0 ? "g" : "r", "Lãi mỗi đơn", T.netOrders ? money(profit / T.netOrders) : "–", "hoà vốn khi ROAS ≥ " + (rev - cogs - extra > 0 ? (rev / (rev - cogs - extra)).toFixed(2) + "x" : "–"), profit < 0);
  // thanh chia doanh thu
  const parts = [["Giá vốn", cogs, "var(--warn)"], ["Quảng cáo", A.spend, "var(--blue)"], ["Chi phí khác", extra, "var(--muted)"], [profit >= 0 ? "Lãi" : "Lỗ", Math.abs(profit), profit >= 0 ? "var(--accent)" : "var(--bad)"]];
  const base = Math.max(1, rev, cogs + A.spend + extra);
  $("pl-bar").innerHTML = parts.map(([l, v, c]) => (v > 0 ? `<div style="width:${(v / base) * 100}%;background:${c}" title="${l}: ${money(v)}"></div>` : "")).join("");
  $("pl-legend").innerHTML = parts.map(([l, v, c]) => `<span><i style="background:${c}"></i>${l} ${rev ? Math.round((v / rev) * 100) + "%" : ""}</span>`).join("");
  // biểu đồ lãi lỗ theo ngày (phí khác chia theo số đơn trong ngày không tính được chính xác đơn hoàn, nên chia đều)
  const days = d.daily, extraDay = days.length ? extra / days.length : 0;
  const vals = days.map((x) => ({ day: x.day, v: x.net - K.costOf(x.items) - x.spend - extraDay }));
  const W = Math.max(320, days.length * 26 + 50), H = 180, pad = { l: 48, r: 6, t: 10, b: 24 };
  const mx = Math.max(1, ...vals.map((x) => x.v)), mn = Math.min(0, ...vals.map((x) => x.v));
  const y = (v) => pad.t + (H - pad.t - pad.b) * ((mx - v) / (mx - mn || 1));
  const short = (v) => { const a = Math.abs(v), s = v < 0 ? "−" : ""; return s + (a >= 1e6 ? (a / 1e6).toLocaleString("vi-VN", { maximumFractionDigits: 1 }) + "tr" : a >= 1e3 ? Math.round(a / 1e3) + "k" : String(Math.round(a))); };
  const step = (W - pad.l - pad.r) / Math.max(1, days.length), bw = Math.min(16, step - 6), every = Math.ceil(days.length / 10);
  let svg = `<svg viewBox="0 0 ${W} ${H}" width="${W}">`;
  [mx, 0, mn].filter((v, i, a) => a.indexOf(v) === i).forEach((v) => { svg += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${pad.l - 6}" y="${y(v) + 3}" text-anchor="end">${short(v)}</text>`; });
  vals.forEach((x, i) => { const cx = pad.l + step * i + step / 2, top = Math.min(y(x.v), y(0)), h = Math.max(1, Math.abs(y(x.v) - y(0)));
    svg += `<rect x="${cx - bw / 2}" y="${top}" width="${bw}" height="${h}" rx="2" fill="${x.v >= 0 ? "var(--accent)" : "var(--bad)"}"><title>${fdate(x.day)}: ${x.v >= 0 ? "lãi" : "lỗ"} ${money(Math.abs(x.v))}</title></rect>`;
    if (i % every === 0) svg += `<text x="${cx}" y="${H - 8}" text-anchor="middle">${x.day.slice(8, 10)}/${x.day.slice(5, 7)}</text>`; });
  $("pl-chart").innerHTML = svg + "</svg>";
  const cell = (v) => `<td class="r ${v < 0 ? "neg" : ""}"><b>${fmt(v)}</b></td>`;
  const camps = A.campaigns.map((c) => { const g = K.costOf(c.items); return { ...c, g, p: (c.net || 0) - g - c.spend }; }).sort((a, b) => b.p - a.p);
  $("pl-camps").innerHTML = camps.length ? camps.map((c) => `<tr><td>${esc(c.name)}</td><td class="r">${fmt(c.spend)}</td><td class="r">${fmt(c.net)}</td><td class="r">${fmt(c.g)}</td>${cell(c.p)}</tr>`).join("") : `<tr><td colspan="5" class="empty">Chưa có số liệu quảng cáo.</td></tr>`;
  const shops = (d.byShop || []).map((s) => { const g = K.costOf(s.items); return { ...s, g, p: (s.net || 0) - g }; }).sort((a, b) => b.p - a.p);
  $("pl-shops").innerHTML = shops.length ? shops.map((s) => `<tr><td>${esc(s.name)}</td><td class="r">${fmt(s.net)}</td><td class="r">${fmt(s.g)}</td>${cell(s.p)}</tr>`).join("") : `<tr><td colspan="4" class="empty">Không có đơn.</td></tr>`;
  if (!$("pl-prods").contains(document.activeElement)) {
    const opts = (sel) => `<option value="">Tự khớp theo tên</option>${K.all.slice().sort((a, b) => a.name.localeCompare(b.name, "vi")).map((p) => `<option value="${esc(p.id)}"${sel === p.id ? " selected" : ""}>${esc(p.name)}</option>`).join("")}<option value="__avg"${sel === "__avg" ? " selected" : ""}>Giá vốn trung bình</option>`;
    plProds = d.products || []; let bad = 0;
    $("pl-prods").innerHTML = plProds.length ? plProds.map((p, i) => { const m = K.match(p.name); const unsure = !m.saved && (!m.label || m.jars > 1); if (!m.label) bad++;
      return `<tr><td>${esc(p.name)}<div class="hint" style="font-size:11px">${m.saved ? "đã lưu" : m.label ? "tự khớp" + (m.jars > 1 ? ", tự đoán " + m.jars + " lọ" : "") : `<span class="neg">chưa khớp, đang tính giá vốn TB</span>`}${m.noCost ? ` · <span class="neg">sản phẩm này chưa nhập hàng lần nào</span>` : ""}</div></td>
      <td><select data-map-prod="${i}">${opts(m.productId)}</select></td>
      <td><input data-map-jars="${i}" inputmode="numeric" value="${m.jars}" style="width:56px"></td>
      <td class="r">${fmt(p.qty)}</td><td class="r">${fmt(m.unit)}</td>
      <td><button class="btn sm${unsure ? "" : " ghost"}" type="button" data-map-save="${i}">Lưu</button></td></tr>`; }).join("") : `<tr><td colspan="6" class="empty">Không có sản phẩm.</td></tr>`;
    $("pl-map").open = $("pl-map").open || bad > 0;
    $("pl-maperr").hidden = !itemMapErr;
    const missing = plProds.filter((p) => { const m = K.match(p.name); return !m.label && m.jars === 1; });
    $("pl-import").hidden = !missing.length; $("pl-import").textContent = `Thêm ${missing.length} sản phẩm từ Pancake vào mục Sản phẩm`;
    $("pl-import").onclick = async () => {
      $("pl-import").disabled = true;
      try { for (const p of missing) if (!S.products.some((x) => normName(x.name) === normName(p.name))) await add("products", { name: p.name, unit: "lọ", salePrice: 0 }); toast("Đã thêm " + missing.length + " sản phẩm. Nhớ ghi lần nhập hàng để có giá vốn."); }
      catch (err) { toast(errMsg(err)); }
      $("pl-import").disabled = false; renderPL();
    };
  }
}

var plProds = [];
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-map-save]"); if (!b) return;
  const i = +b.dataset.mapSave, p = plProds[i]; if (!p) return;
  const pid = document.querySelector(`[data-map-prod="${i}"]`).value, jars = Math.max(1, Math.min(99, parseNum(document.querySelector(`[data-map-jars="${i}"]`).value) || 1));
  b.disabled = true;
  const { error } = await sb.from("item_map").upsert({ name: p.name, product_id: pid, jars, updated_at: Date.now() });
  b.disabled = false; b.blur();
  if (error) return toast("Chưa lưu được: " + (/item_map/.test(error.message) ? "cần chạy đoạn SQL them-bang-combo.sql trên Supabase" : error.message));
  itemMap[p.name] = { name: p.name, product_id: pid, jars }; toast("Đã lưu cách tính " + p.name); renderPL();
});

/* ---------- lấy sản phẩm từ Pancake ---------- */
$("prod-sync").onclick = async () => {
  const b = $("prod-sync"); b.disabled = true; b.textContent = "Đang lấy từ Pancake…";
  try {
    const d = await api(`/api/stats?from=${addDays(today(), -30)}&to=${today()}`);
    const have = new Set(S.products.map((p) => normName(p.name)));
    const known = (n) => { const k = normName(n); return [...have].some((h) => h && (h === k || k.includes(h) || h.includes(k))); };
    const list = (d.products || []).filter((p) => guessJars(p.name) === 1 && !(itemMap[p.name] && itemMap[p.name].product_id) && !known(p.name));
    for (const p of list) { if (known(p.name)) continue; await add("products", { name: p.name, unit: "lọ", salePrice: 0 }); have.add(normName(p.name)); }
    const combos = (d.products || []).filter((p) => guessJars(p.name) > 1).length;
    toast(list.length ? `Đã thêm ${list.length} sản phẩm` : "Không có sản phẩm mới");
    $("prod-sync-hint").textContent = `Lấy lúc ${new Date().toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}: thêm ${list.length} sản phẩm mới${combos ? `, bỏ qua ${combos} combo (quy ra số lọ ở tab Đơn & QC)` : ""}. Nhớ ghi lần nhập hàng để có giá vốn.`;
  } catch (err) { toast(err.message); }
  b.disabled = false; b.textContent = "Lấy sản phẩm đang bán trên Pancake";
};
