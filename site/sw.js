// Monroe Buff service worker: push notifications + open-on-tap.
const VERSION = "mb-27";
self.addEventListener("install", (e) => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { title: "Monroe Buff", body: event.data ? event.data.text() : "" }; }
  const title = d.title || "Monroe Buff";
  const opts = {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: d.icon || "/icons/icon-192.png",
    badge: d.badge || "/icons/badge-96.png",
    data: { url: d.url || "/", call_id: d.call_id || "" },
    timestamp: Date.now(),
  };
  if (d.image) opts.image = d.image;
  const tell = self.clients.matchAll({ type: "window", includeUncontrolled: true })
    .then((cs) => cs.forEach((c) => c.postMessage({ type: "push", data: d })))
    .catch(() => {});
  event.waitUntil(Promise.all([self.registration.showNotification(title, opts).catch(() => {}), tell]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const target = new URL(data.url || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of all) {
      if (new URL(c.url).origin === self.location.origin) {
        await c.focus().catch(() => {});
        if (data.call_id) c.postMessage({ type: "open-call", id: data.call_id });
        else if ((data.url || "").includes("#admin")) c.postMessage({ type: "open-admin" });
        else if ("navigate" in c) await c.navigate(target).catch(() => {});
        return;
      }
    }
    await self.clients.openWindow(target);
  })());
});

self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil((async () => {
    try {
      const cfg = await fetch("/api/config").then((r) => r.json());
      const key = cfg.vapid_public_key;
      const raw = Uint8Array.from(atob((key + "===".slice((key.length + 3) % 4)).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
      const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: raw });
      await fetch("/api/subscribe", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ subscription: sub.toJSON() }) });
    } catch (e) {}
  })());
});
