/**
 * Shows phone notifications, and opens the right page on a tap.
 * It stores nothing: pages here hold personal data, so there is no cache and
 * no fetch handler.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data ? event.data.json() : {};
  } catch {
    // Not ours. The browser still expects something to be shown.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Hostel ERP", {
      body: message.body || "",
      // A newer one of the same kind takes the older one's place.
      tag: message.tag,
      renotify: Boolean(message.tag),
      icon: "/icon/192",
      data: { url: message.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      // "/open" picks the hostel, then goes on to the page in "to".
      const page = url.searchParams.get("to") || url.pathname;
      const open = windows.find((client) => new URL(client.url).pathname === page);
      if (!open) return self.clients.openWindow(url.href);
      // Not every browser lets a page be moved from here.
      const moved = await open.navigate(url.href).catch(() => null);
      return moved ? moved.focus() : self.clients.openWindow(url.href);
    })(),
  );
});
