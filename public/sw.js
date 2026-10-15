// LeadLens Service Worker for Web Push Notifications
self.addEventListener("push", function (event) {
  if (!event.data) return;

  try {
    const data = event.data.json();
    const title = data.title || "LeadLens Alert";
    const options = {
      body: data.body || "",
      icon: data.icon || "/leadlens-official-logo.png",
      badge: data.badge || "/leadlens-official-logo.png",
      tag: data.tag || "leadlens-notification",
      data: data.data || { url: "/" },
      renotify: true,
      requireInteraction: true,
    };

    event.waitUntil(self.registration.showNotification(title, options));
  } catch (err) {
    console.error("[sw] Failed to parse push notification payload:", err);
  }
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then(function (clientList) {
      // Check if client is already open and can navigate
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        if (client.url === targetUrl && "focus" in client) {
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
