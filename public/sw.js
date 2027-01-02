self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "clear-notifications") return;
  event.waitUntil(
    self.registration.getNotifications().then((notifications) => {
      notifications.forEach((notification) => notification.close());
    })
  );
});

self.addEventListener("push", (event) => {
  let notice = {};
  try {
    notice = event.data ? event.data.json() : {};
  } catch {
    notice = { body: event.data ? event.data.text() : "" };
  }

  if (notice && typeof notice === "object" && notice.clear === true) {
    event.waitUntil(
      self.registration.getNotifications().then((notifications) => {
        notifications.forEach((notification) => notification.close());
      })
    );
    return;
  }

  const title = typeof notice.title === "string" ? notice.title : "SKS Project";
  const body = typeof notice.body === "string" ? notice.body : "";
  const url = typeof notice.url === "string" ? notice.url : "/";
  const tag = typeof notice.tag === "string" ? notice.tag : undefined;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      for (const windowClient of windows) {
        if (
          new URL(windowClient.url).origin === self.location.origin
          && windowClient.visibilityState === "visible"
        ) {
          windowClient.postMessage({ type: "push-notification", title, body, tag });
        }
      }
      return self.registration.showNotification(title, {
        body,
        icon: "/icons/sks-logo.webp",
        badge: "/icons/sks-logo.webp",
        data: { url },
        tag,
        renotify: Boolean(tag),
      });
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const path = event.notification.data && typeof event.notification.data.url === "string"
    ? event.notification.data.url
    : "/";
  const target = new URL(path, self.location.origin);
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      for (const windowClient of windows) {
        if (new URL(windowClient.url).origin !== self.location.origin) continue;
        await windowClient.navigate(target.href);
        return windowClient.focus();
      }
      return self.clients.openWindow(target.href);
    })
  );
});
