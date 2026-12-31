/** Cache that holds files shared from Android until the app page picks them up. */
export const SHARE_CACHE = "c4l1n-share";

export interface SharedContent {
  title: string;
  text: string;
  files: File[];
}

/** Reads what the service worker stored for a share, then clears it. Returns null if nothing is waiting. */
export async function takeShared(): Promise<SharedContent | null> {
  if (typeof caches === "undefined") return null;
  const cache = await caches.open(SHARE_CACHE);
  const metaRes = await cache.match("meta");
  if (!metaRes) return null;
  const meta = (await metaRes.json()) as { title: string; text: string };
  const files: File[] = [];
  for (const req of await cache.keys()) {
    if (!new URL(req.url).pathname.includes("file-")) continue;
    const res = await cache.match(req);
    if (!res) continue;
    const name = decodeURIComponent(res.headers.get("x-file-name") ?? "shared-file");
    files.push(new File([await res.blob()], name, { type: res.headers.get("content-type") ?? "" }));
  }
  for (const req of await cache.keys()) await cache.delete(req);
  return { ...meta, files };
}
