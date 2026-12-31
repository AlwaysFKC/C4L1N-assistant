// Checks a deployed copy of C4L1N. Usage: node e2e/check-deploy.mjs https://your-app.vercel.app
const base = (process.argv[2] ?? "").replace(/\/$/, "");
if (!base) {
  console.log("Usage: node e2e/check-deploy.mjs <url>");
  process.exit(2);
}

let failures = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failures++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};

for (const p of ["/", "/notes", "/calendar", "/settings", "/share-received"]) {
  const r = await fetch(base + p);
  const type = r.headers.get("content-type") ?? "";
  check(`${p} serves the app`, r.status === 200 && type.includes("text/html"), `${r.status} ${type}`);
}

const manifestRes = await fetch(`${base}/manifest.webmanifest`);
const manifest = await manifestRes.json();
check("manifest loads", manifestRes.status === 200, manifest.name);
check("manifest has 192 and 512 PNG icons", ["192x192", "512x512"].every((s) => manifest.icons?.some((i) => i.sizes === s && i.type === "image/png")));
check("manifest has the share target", manifest.share_target?.action === "/share");

for (const icon of manifest.icons ?? []) {
  const r = await fetch(new URL(icon.src, `${base}/`));
  check(`icon ${icon.src}`, r.status === 200 && (r.headers.get("content-type") ?? "").startsWith("image/"));
}

const sw = await fetch(`${base}/sw.js`);
check("service worker is served as JavaScript", sw.status === 200 && (sw.headers.get("content-type") ?? "").includes("javascript"));
check("service worker is not cached", (sw.headers.get("cache-control") ?? "").includes("no-cache"), sw.headers.get("cache-control") ?? "");
check("service worker has the share handler", (await sw.text()).includes("share-received"));

const html = await (await fetch(`${base}/`)).text();
const asset = html.match(/assets\/index-[^"]+\.js/)?.[0];
check("main script found", Boolean(asset));
if (asset) {
  const js = await (await fetch(`${base}/${asset}`)).text();
  check("Supabase URL is built in", /https:\/\/[a-z0-9]+\.supabase\.co/.test(js));
  check("a publishable key is built in", js.includes("sb_publishable_") || js.includes("eyJ"));
  // The library mentions the "sb_secret_" prefix in its own code, so look for a whole key instead.
  check("no secret key is built in", !/sb_secret_[A-Za-z0-9_-]{16,}/.test(js));
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
process.exit(failures ? 1 : 0);
