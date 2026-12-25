// Mục "Đơn hàng & Quảng cáo": lấy đơn từ Pancake POS và chi phí từ tài khoản quảng cáo Facebook.
// Chỉ chủ app và quản lý gọi được (kiểm tra ở đây, trên máy chủ). Khoá API nằm trong biến môi trường Vercel,
// không bao giờ gửi xuống trình duyệt.
import { json, fail, caller, env } from "./_lib.js";
import { listShops } from "./shops.js";

const FB_VER = "v21.0";
const STATUS = { 0: "Mới", 17: "Chờ xác nhận", 11: "Chờ hàng", 20: "Đã đặt hàng", 1: "Đã xác nhận", 8: "Đang đóng hàng", 9: "Chờ chuyển hàng",
  12: "Chờ in", 13: "Đã in", 2: "Đã gửi hàng", 3: "Đã nhận", 16: "Đã thu tiền", 4: "Đang hoàn", 15: "Hoàn một phần", 5: "Đã hoàn", 6: "Đã huỷ", 7: "Đã xoá" };
const CANCEL = new Set([6, 7]), RETURN = new Set([4, 5, 15]), PENDING = new Set([0, 17]);

const num = (v) => (typeof v === "number" && isFinite(v) ? v : typeof v === "string" && v.trim() !== "" && isFinite(+v) ? +v : 0);
const pick = (...vals) => vals.find((v) => v !== undefined && v !== null && v !== "");
const vnDay = (d) => new Date(new Date(d).getTime() + 7 * 3600e3).toISOString().slice(0, 10);

export function normOrder(o) {
  const status = num(o.status);
  const items = Array.isArray(o.items) ? o.items : [];
  const phone = String(pick(o.bill_phone_number, o.customer?.phone_numbers?.[0], o.shipping_address?.phone_number, "") || "");
  const address = String(pick(o.shipping_address?.full_address, o.shipping_address?.address, o.bill_address, "") || "");
  const sellerObj = pick(o.assigning_seller, o.assigning_care, o.creator) || {};
  const revenue = num(pick(o.total_price_after_sub_discount, o.total_price, o.cod));
  const created = pick(o.inserted_at, o.created_at, o.time_send_partner);
  const missing = [];
  if (!String(pick(o.bill_full_name, o.customer?.name, o.shipping_address?.full_name, "") || "").trim()) missing.push("tên khách");
  if (!/^(0|\+?84)\d{9}$/.test(phone.replace(/[\s.-]/g, ""))) missing.push("SĐT");
  if (address.trim().length < 8) missing.push("địa chỉ");
  if (!items.length) missing.push("sản phẩm");
  if (revenue <= 0) missing.push("giá tiền");
  if (!sellerObj.name) missing.push("người chốt");
  return {
    id: String(pick(o.id, o.system_id, "")),
    day: created ? vnDay(created.endsWith?.("Z") || /[+-]\d\d:?\d\d$/.test(created) ? created : created + "Z") : "",
    status, statusName: String(pick(o.status_name, STATUS[status], "Khác")),
    revenue, seller: String(sellerObj.name || "Chưa gán"),
    customer: String(pick(o.bill_full_name, o.customer?.name, "") || ""),
    adId: String(pick(o.ad_id, o.p_utm_content, "") || ""),
    source: String(pick(o.order_sources_name, o.page?.name, o.account_name, "") || ""),
    shop: String(o.__shop || ""),
    qty: items.reduce((a, it) => a + num(it.quantity || 1), 0),
    items: items.map((it) => ({ name: String(pick(it.variation_info?.name, it.product_name, it.name, it.variation_info?.product_name, "") || "").trim() || "(không tên)", qty: num(it.quantity || 1) })),
    missing,
  };
}

async function shopOrders(shop, key, fromUnix, toUnix) {
  const all = []; let raw0 = null;
  for (let page = 1; page <= 40; page++) {
    const u = new URL(`https://pos.pages.fm/api/v1/shops/${encodeURIComponent(shop)}/orders`);
    u.search = new URLSearchParams({ api_key: key, page_size: "100", page_number: String(page), startDateTime: String(fromUnix), endDateTime: String(toUnix) });
    const r = await fetch(u).catch(() => null);
    if (!r || !r.ok) return { error: `báo lỗi ${r ? r.status : "mạng"}, kiểm tra lại khoá API`, orders: all };
    const j = await r.json();
    const rows = Array.isArray(j.data) ? j.data : [];
    if (!raw0 && rows[0]) raw0 = rows[0];
    all.push(...rows);
    const totalPages = num(j.total_pages) || (rows.length < 100 ? page : page + 1);
    if (page >= totalPages || !rows.length) break;
  }
  return { orders: all, raw0 };
}

// Lấy đơn của mọi cửa hàng: danh sách nhập trong app, cộng thêm cửa hàng cài bằng biến môi trường (nếu có).
async function pancakeOrders(fromUnix, toUnix) {
  const shops = (await listShops()).map((s) => ({ id: s.id, name: s.name, key: s.api_key }));
  const envKey = env("PANCAKE_API_KEY");
  env("PANCAKE_SHOP_ID").split(",").map((x) => x.trim()).filter(Boolean).forEach((id) => { if (envKey && !shops.some((s) => s.id === id)) shops.push({ id, name: "Cửa hàng " + id, key: envKey }); });
  if (!shops.length) return { error: "Chưa thêm cửa hàng Pancake nào (chủ app thêm ở ô Cửa hàng Pancake phía trên)", orders: [], shops: [] };
  const res = await Promise.all(shops.map((s) => shopOrders(s.id, s.key, fromUnix, toUnix)));
  const orders = [], errors = []; let raw0 = null;
  res.forEach((r, i) => {
    r.orders.forEach((o) => { o.__shop = shops[i].name; orders.push(o); });
    if (r.error) errors.push(`${shops[i].name}: ${r.error}`);
    raw0 = raw0 || r.raw0;
  });
  return { orders, raw0, error: errors.join("; ") || undefined, shops: shops.map((s) => s.name) };
}

function actionVal(actions, types) {
  if (!Array.isArray(actions)) return 0;
  return actions.filter((a) => types.includes(a.action_type)).reduce((s, a) => s + num(a.value), 0);
}
const MSG = ["onsite_conversion.messaging_conversation_started_7d"];
const BUY = ["purchase", "offsite_conversion.fb_pixel_purchase", "onsite_conversion.purchase", "omni_purchase"];

async function fbInsights(from, to) {
  const token = env("FB_ACCESS_TOKEN");
  const accounts = env("FB_AD_ACCOUNT_IDS").split(",").map((s) => s.trim().replace(/^act_/, "")).filter(Boolean);
  if (!token || !accounts.length) return { error: "Chưa cài khoá quảng cáo Facebook (FB_ACCESS_TOKEN, FB_AD_ACCOUNT_IDS)" };
  const range = JSON.stringify({ since: from, until: to });
  const ads = [], daily = {}, errors = [];
  for (const acc of accounts) {
    const get = async (params) => {
      const out = []; let url = `https://graph.facebook.com/${FB_VER}/act_${acc}/insights?` + new URLSearchParams({ ...params, time_range: range, limit: "500", access_token: token });
      for (let i = 0; i < 20 && url; i++) {
        const r = await fetch(url); const j = await r.json();
        if (!r.ok) throw new Error(j?.error?.message || "lỗi " + r.status);
        out.push(...(j.data || [])); url = j.paging?.next || "";
      }
      return out;
    };
    try {
      const rows = await get({ level: "ad", fields: "ad_id,ad_name,campaign_id,campaign_name,spend,impressions,clicks,actions" });
      rows.forEach((x) => ads.push({ acc, adId: x.ad_id, campaign: x.campaign_name || "(không tên)", spend: num(x.spend), impressions: num(x.impressions), clicks: num(x.clicks), messages: actionVal(x.actions, MSG), purchases: actionVal(x.actions, BUY) }));
      const days = await get({ level: "account", time_increment: "1", fields: "spend,actions" });
      days.forEach((d) => { const k = d.date_start; daily[k] = daily[k] || { spend: 0, messages: 0 }; daily[k].spend += num(d.spend); daily[k].messages += actionVal(d.actions, MSG); });
    } catch (e) { errors.push(`Tài khoản ${acc}: ${e.message}`); }
  }
  return { ads, daily, error: errors.join("; ") || undefined };
}

export function aggregate(orders, fb, from, to) {
  const inRange = orders.filter((o) => !o.day || (o.day >= from && o.day <= to));
  const valid = inRange.filter((o) => !CANCEL.has(o.status));
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const totals = {
    orders: inRange.length, valid: valid.length,
    canceled: inRange.filter((o) => CANCEL.has(o.status)).length,
    returned: inRange.filter((o) => RETURN.has(o.status)).length,
    pending: inRange.filter((o) => PENDING.has(o.status)).length,
    revenue: sum(valid, (o) => o.revenue), qty: sum(valid, (o) => o.qty),
    incomplete: inRange.filter((o) => o.missing.length).length,
  };
  const byStatus = {}; inRange.forEach((o) => { byStatus[o.statusName] = (byStatus[o.statusName] || 0) + 1; });
  const staff = {};
  inRange.forEach((o) => {
    const s = staff[o.seller] || (staff[o.seller] = { name: o.seller, orders: 0, valid: 0, canceled: 0, returned: 0, revenue: 0, incomplete: 0, missingCount: {} });
    s.orders++; if (CANCEL.has(o.status)) s.canceled++; else { s.valid++; s.revenue += o.revenue; }
    if (RETURN.has(o.status)) s.returned++;
    if (o.missing.length) { s.incomplete++; o.missing.forEach((m) => (s.missingCount[m] = (s.missingCount[m] || 0) + 1)); }
  });
  const shopsAgg = {};
  inRange.forEach((o) => {
    const k = o.shop || "Pancake";
    const s = shopsAgg[k] || (shopsAgg[k] = { name: k, orders: 0, valid: 0, canceled: 0, revenue: 0, incomplete: 0 });
    s.orders++; if (CANCEL.has(o.status)) s.canceled++; else { s.valid++; s.revenue += o.revenue; }
    if (o.missing.length) s.incomplete++;
  });
  // "net" = đơn chốt không bị hoàn: dùng để tính lãi lỗ (đơn hoàn không có tiền về).
  const isNet = (o) => !CANCEL.has(o.status) && !RETURN.has(o.status);
  const net = inRange.filter(isNet);
  totals.netRevenue = sum(net, (o) => o.revenue); totals.netOrders = net.length; totals.netQty = sum(net, (o) => o.qty);
  totals.returnedRevenue = sum(valid.filter((o) => RETURN.has(o.status)), (o) => o.revenue);
  const prod = {};
  net.forEach((o) => o.items.forEach((it) => { const p = prod[it.name] || (prod[it.name] = { name: it.name, qty: 0 }); p.qty += it.qty; }));
  inRange.forEach((o) => { if (isNet(o)) { const s = shopsAgg[o.shop || "Pancake"]; s.net = (s.net || 0) + o.revenue; s.items = s.items || {}; o.items.forEach((it) => (s.items[it.name] = (s.items[it.name] || 0) + it.qty)); } });
  const days = {};
  for (let d = new Date(from + "T00:00:00Z"); d <= new Date(to + "T00:00:00Z"); d = new Date(d.getTime() + 864e5)) days[d.toISOString().slice(0, 10)] = { orders: 0, revenue: 0, spend: 0, messages: 0, net: 0, items: {} };
  net.forEach((o) => { const d = days[o.day]; if (d) { d.net += o.revenue; o.items.forEach((it) => (d.items[it.name] = (d.items[it.name] || 0) + it.qty)); } });
  valid.forEach((o) => { if (days[o.day]) { days[o.day].orders++; days[o.day].revenue += o.revenue; } });
  const ads = { spend: 0, impressions: 0, clicks: 0, messages: 0, purchases: 0, campaigns: [], error: fb.error };
  const camp = {};
  (fb.ads || []).forEach((a) => {
    ads.spend += a.spend; ads.impressions += a.impressions; ads.clicks += a.clicks; ads.messages += a.messages; ads.purchases += a.purchases;
    const c = camp[a.campaign] || (camp[a.campaign] = { name: a.campaign, spend: 0, clicks: 0, messages: 0, orders: 0, revenue: 0, net: 0, items: {}, adIds: new Set() });
    c.spend += a.spend; c.clicks += a.clicks; c.messages += a.messages; c.adIds.add(a.adId);
  });
  const adToCamp = {}; Object.values(camp).forEach((c) => c.adIds.forEach((id) => (adToCamp[id] = c)));
  let linked = 0;
  valid.forEach((o) => { const c = adToCamp[o.adId]; if (c) { c.orders++; c.revenue += o.revenue; linked++; if (isNet(o)) { c.net += o.revenue; o.items.forEach((it) => (c.items[it.name] = (c.items[it.name] || 0) + it.qty)); } } });
  ads.campaigns = Object.values(camp).map(({ adIds, ...c }) => c).sort((a, b) => b.spend - a.spend);
  ads.linkedOrders = linked;
  Object.entries(fb.daily || {}).forEach(([k, v]) => { if (days[k]) { days[k].spend += v.spend; days[k].messages += v.messages; } });
  const incomplete = inRange.filter((o) => o.missing.length).slice(0, 300).map((o) => ({ id: o.id, shop: o.shop, day: o.day, seller: o.seller, customer: o.customer, statusName: o.statusName, missing: o.missing }));
  return { totals, byStatus, products: Object.values(prod).sort((a, b) => b.qty - a.qty), byShop: Object.values(shopsAgg).sort((a, b) => b.revenue - a.revenue), staff: Object.values(staff).sort((a, b) => b.revenue - a.revenue), daily: Object.entries(days).map(([day, v]) => ({ day, ...v })), ads, incomplete };
}

export async function GET(request) {
  const me = await caller(request);
  if (!me) return fail("Bạn cần đăng nhập lại", 401);
  if (!["owner", "manager"].includes(me.role)) return fail("Chỉ chủ app và quản lý xem được mục này", 403);
  const q = new URL(request.url).searchParams;
  const re = /^\d{4}-\d{2}-\d{2}$/;
  const from = q.get("from"), to = q.get("to");
  if (!re.test(from || "") || !re.test(to || "") || from > to) return fail("Khoảng ngày không hợp lệ");
  const fromUnix = Math.floor(Date.parse(from + "T00:00:00+07:00") / 1000), toUnix = Math.floor(Date.parse(to + "T23:59:59+07:00") / 1000);
  const [pc, fb] = await Promise.all([pancakeOrders(fromUnix, toUnix), fbInsights(from, to).catch((e) => ({ error: e.message }))]);
  const orders = (pc.orders || []).map(normOrder);
  const out = aggregate(orders, fb, from, to);
  out.pancakeError = pc.error;
  if (q.get("debug") === "1" && me.role === "owner") out.debugOrderKeys = pc.raw0 ? Object.keys(pc.raw0) : [];
  return json(out);
}
