/// <reference lib="webworker" />
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { SHARE_CACHE } from "./share-cache";

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<string | { url: string; revision: string | null }> };

precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();
registerRoute(new NavigationRoute(createHandlerBoundToURL("/index.html"), { denylist: [/^\/share$/] }));

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") void self.skipWaiting();
});
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Android share sheet: the OS POSTs the shared text and files to /share.
self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || url.pathname !== "/share") return;
  event.respondWith(
    (async () => {
      const form = await event.request.formData();
      const cache = await caches.open(SHARE_CACHE);
      for (const key of await cache.keys()) await cache.delete(key);
      const meta = {
        title: String(form.get("title") ?? ""),
        text: String(form.get("text") ?? ""),
      };
      await cache.put("meta", new Response(JSON.stringify(meta), { headers: { "content-type": "application/json" } }));
      let n = 0;
      for (const entry of form.getAll("files")) {
        if (!(entry instanceof File)) continue;
        await cache.put(
          `file-${n++}`,
          new Response(entry, { headers: { "x-file-name": encodeURIComponent(entry.name), "content-type": entry.type } }),
        );
      }
      return Response.redirect("/share-received", 303);
    })(),
  );
});
