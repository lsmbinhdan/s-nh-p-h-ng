// Supabase gọi hàm này mỗi khi có thông báo mới (bảng notifs). Hàm gửi thông báo đẩy qua OneSignal
// tới mọi tài khoản trừ người vừa làm.
import { json, fail, env, safeEqual } from "./_lib.js";

const TAB = { import: "nhap-hang", pay: "cong-no", cash: "thu", low: "thong-bao" };

export async function POST(request) {
  if (!safeEqual(request.headers.get("x-webhook-secret"), env("WEBHOOK_SECRET"))) return fail("unauthorized", 401);
  let body; try { body = await request.json(); } catch { return fail("bad json"); }
  const rec = body.record || {};
  const recipients = (Array.isArray(body.recipients) ? body.recipients : []).filter((x) => /^[0-9a-f-]{36}$/.test(x));
  if (!recipients.length) return json({ ok: true, skipped: "no recipients" });

  const origin = new URL(request.url).origin;
  const title = String(rec.title || "Sổ Nhập Hàng").slice(0, 120);
  const text = String(rec.body || "").slice(0, 400) || title;
  const r = await fetch("https://api.onesignal.com/notifications?c=push", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Key ${env("ONESIGNAL_REST_API_KEY")}` },
    body: JSON.stringify({
      app_id: env("ONESIGNAL_APP_ID") || env("VITE_ONESIGNAL_APP_ID"),
      target_channel: "push",
      include_aliases: { external_id: recipients },
      headings: { en: title, vi: title },
      contents: { en: text, vi: text },
      url: `${origin}/?tab=${TAB[rec.type] || "thong-bao"}`,
      web_push_topic: rec.type === "low" ? "low-stock" : undefined,
      ttl: 86400,
      priority: 10,
    }),
  });
  const out = await r.json().catch(() => ({}));
  if (!r.ok) { console.error("OneSignal", r.status, out); return json({ ok: false, status: r.status, out }, 502); }
  return json({ ok: true, id: out.id });
}
