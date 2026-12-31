# C4L1N

Notes, files and a calendar that stay in sync between your Android phone and your Windows PC.

C4L1N is a **local-first PWA**: it works offline, keeps its data on each device, and syncs through a
private cloud server (Supabase). A direct phone-to-PC mode is planned and the code is already
structured for it.

Live: https://c4l1n-assistant.vercel.app

## Status

Early development. See [docs/roadmap.md](docs/roadmap.md) for what works and what is next.

| Area | State |
|---|---|
| Local database, soft deletes, last-write-wins merge | done, tested |
| Sync engine and Supabase adapter | done; tested in memory and between two real browsers against Supabase (`pnpm e2e:sync`) |
| Supabase schema (tables, row level security, storage) | applied and verified |
| Notes, files, calendar, settings UI | done, builds; not yet tested by hand on a phone |
| Direct phone-to-PC sync | planned |

## Features

- Notes in Markdown, organized by course and tag. Notes made on the phone show up on the PC.
- Upload text files, documents and class notes. View them in the app and download them again.
- Calendar with events and dates, linked to notes and courses. Import and export .ics files.
- Works offline. Changes sync when the connection returns.
- Installable on Android (Chrome) and Windows (Edge/Chrome). Share files to C4L1N from the Android share sheet.
- CALIN, a small assistant with ready-made answers (no AI, no network). It reads your own data to tell you about your day, counts notes and files, and explains how to write notes, upload files, sync and back up. See [docs/assistant.md](docs/assistant.md).
- English and Spanish. Follows the browser language; change it in Settings.
- Runs without an account in local-only mode; sign in to sync.

## Quick start

Requirements: Node 22+ and pnpm 9.

```
pnpm install
pnpm dev          # http://localhost:5173
pnpm test         # unit and property tests
pnpm build
pnpm e2e           # offline browser test; run after a build WITHOUT .env.local, needs Edge or Chrome
pnpm e2e:sync      # two-device test against your Supabase project; run after a build WITH .env.local
```

Without configuration the app runs in local-only mode. To enable sync, follow
[docs/supabase-setup.md](docs/supabase-setup.md) and put the values in `.env.local`.

## Documentation

- [Design](docs/design.md): architecture, data model, decisions.
- [Sync](docs/sync.md): how merging works and how to add a new transport.
- [Supabase setup](docs/supabase-setup.md): create the project and apply the schema.
- [Deploying](docs/deploy.md)
- [Direct sync plan](docs/direct-sync.md)
- [Roadmap](docs/roadmap.md)

## Project layout

```
src/core/      data model, local database, store, merge rule
src/sync/      sync engine, adapter interface, Supabase and in-memory adapters
src/ui/        React screens and components
src/i18n/      English and Spanish strings (add a language by adding a file next to es.ts)
supabase/      SQL migrations
docs/          design and setup guides
```

## License

Not chosen yet.
