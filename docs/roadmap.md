# Roadmap

## Done
- [x] Project scaffold: Vite, React, TypeScript, PWA manifest and service worker
- [x] Data model, local database, store with soft deletes
- [x] Last-write-wins merge with property tests
- [x] Sync engine, in-memory adapter, Supabase adapter
- [x] Supabase schema with row level security and file bucket

## Next
- [x] App shell and navigation
- [x] Notes: list, search, Markdown editor and preview
- [x] Files: upload, list, view, download
- [x] Calendar: month view, day agenda, events linked to notes
- [x] Courses and tags
- [x] Settings: account sign-in, sync status
- [x] Android share target (receive files and text); needs a test on a real phone
- [x] Deployed on Vercel: https://c4l1n-assistant.vercel.app

## Also done
- [x] Today page (any day), tasks, checklists in notes, repeating events, trash
- [x] CALIN knows about tasks and repeating events
- [x] Assistant with ready-made answers and shortcuts
- [x] Teal, cream and coral palette
- [x] Realtime nudges from Supabase (instant sync on other devices)
- [x] Backup export and restore (JSON)

## Later
- [ ] Direct phone-to-PC sync (`DirectAdapter`)
- [ ] Reminders (web push, or Capacitor for native notifications)
- [x] `.ics` import and export
- [ ] End-to-end encryption
- [x] Spanish translation (language picker in Settings; follows the browser language by default)
- [ ] Choose a license
