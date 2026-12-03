self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  event.waitUntil(self.registration.showNotification(data.title || "Tablet Time reminder", {
    body: data.body || "A medicine reminder is due. Open Tablet Time and choose a person.",
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag: data.tag || "tablet-time-dose",
    data: { url: "/care" },
    renotify: false,
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
    const destination = new URL("/account?reminder=1", self.location.origin).href;
    const existing = windows.find((window) => new URL(window.url).origin === self.location.origin);
    if (existing) {
      const target = await existing.navigate(destination);
      return (target || existing).focus();
    }
    const target = await clients.openWindow(destination);
    return target?.focus();
  }));
});
