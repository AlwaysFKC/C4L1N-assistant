# Deploying

C4L1N is a static site. Your phone needs to reach it over **HTTPS** to install it as an app and to
use the share target, so you need to host it somewhere.

## Vercel (suggested)

1. Import the GitHub repository in Vercel. The framework preset is Vite; `vercel.json` already sets
   the build command and the single-page-app rewrite.
2. Add the environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` for Production and
   Preview (see [supabase-setup.md](supabase-setup.md)).
3. Deploy. Open the URL on the phone in Chrome, then menu, Install app.

Netlify, Cloudflare Pages and GitHub Pages also work; they need the same single-page-app fallback
to `index.html`.

## Supabase settings for a deployed site

- Authentication, URL Configuration: set the Site URL to the deployed address, and add it to the
  redirect list.

## Checking an install

- Chrome DevTools, Application tab: the manifest has no errors, and the service worker is active.
- Airplane mode: the app still opens and notes can be created.
- Share a file from another Android app and choose C4L1N: it appears in Files.

## Checking a deployed copy

- `node e2e/check-deploy.mjs <url>` checks pages, manifest, icons, service worker and that no secret key is in the bundle.
- `E2E_BASE_URL=<url> pnpm e2e:sync` runs the two-device sync test against the deployed site.
