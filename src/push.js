// Thông báo đẩy qua OneSignal. Mỗi tài khoản là một "external id" = id tài khoản Supabase,
// nên mọi máy đăng nhập cùng tài khoản đều nhận thông báo.
// App ID của OneSignal là mã công khai, không phải bí mật.
const APP_ID = import.meta.env.VITE_ONESIGNAL_APP_ID || "b0fceb88-b8f6-4238-a49f-b98b9b50bd48";
let ready = null;

export const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const isStandalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
export const pushSupported = () => !!APP_ID && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function loadSdk() {
  if (ready) return ready;
  ready = new Promise((resolve) => {
    if (!APP_ID) return resolve(null);
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    const s = document.createElement("script");
    s.src = "https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js"; s.defer = true;
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
    window.OneSignalDeferred.push(async (OneSignal) => {
      try {
        await OneSignal.init({ appId: APP_ID, serviceWorkerPath: "OneSignalSDKWorker.js", serviceWorkerParam: { scope: "/" }, allowLocalhostAsSecureOrigin: true, notifyButton: { enable: false } });
        resolve(OneSignal);
      } catch (e) { console.warn("OneSignal init", e); resolve(null); }
    });
  });
  return ready;
}

export async function pushLogin(userId, onForeground) {
  const OS = await loadSdk(); if (!OS) return;
  try { await OS.login(userId); } catch (e) { console.warn(e); }
  if (onForeground && !pushLogin._bound) {
    pushLogin._bound = true;
    OS.Notifications.addEventListener("foregroundWillDisplay", (ev) => { ev.preventDefault(); const n = ev.notification; onForeground(n.title, n.body); });
  }
}
export async function pushLogout() { const OS = await loadSdk(); if (OS) { try { await OS.logout(); } catch {} } }

export async function pushState() {
  if (!APP_ID) return "off-config";
  if (!pushSupported()) return isIOS && !isStandalone ? "ios-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const OS = await loadSdk(); if (!OS) return "unsupported";
  return OS.User?.PushSubscription?.optedIn ? "on" : "off";
}

// Gọi trực tiếp trong lúc người dùng bấm nút (iPhone bắt buộc).
export async function enablePush() {
  const perm = Notification.requestPermission();
  const res = await perm;
  if (res !== "granted") return "denied";
  const OS = await loadSdk(); if (!OS) return "unsupported";
  try { await OS.Notifications.requestPermission(); await OS.User.PushSubscription.optIn(); } catch (e) { console.warn(e); }
  return OS.User?.PushSubscription?.optedIn ? "on" : "off";
}
export async function disablePush() { const OS = await loadSdk(); if (OS) { try { await OS.User.PushSubscription.optOut(); } catch {} } return "off"; }
