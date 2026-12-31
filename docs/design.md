# Design

## Goals

1. Notes written on the phone appear on the PC, and the other way around.
2. Upload text files, documents and class notes; view and download them on any device.
3. A calendar with dates and annotations.
4. Usable offline. One person first, but nothing blocks distributing it later.

## Decisions

| Decision | Choice | Why |
|---|---|---|
| App type | PWA (Vite, React, TypeScript) | One codebase installs on Android and Windows. Can be wrapped with Capacitor later if native reminders are needed. |
| Main sync path | Cloud server (Supabase) | Works when the PC and phone are not on at the same time or not on the same network. Gives auth, Postgres and file storage without writing a backend. |
| Future sync path | Direct phone-to-PC (LAN or WebRTC) | Same `SyncAdapter` interface, so the engine and UI do not change. |
| Local storage | IndexedDB through Dexie | The app reads and writes locally first. |
| Conflict rule | Last write wins per record | One user, few simultaneous edits. Simple to reason about. CRDTs only if needed. |
| Deletes | Soft (`deletedAt`) | A delete is a change that has to travel to other devices. |
| Account | Optional | Without Supabase configured, the app is local-only. |

## Architecture

```
 UI (React)
   |  reads with live queries, writes through Store
 Store ---- Dexie / IndexedDB (notes, events, files, blobs, meta)
   |
 SyncEngine ---- SyncAdapter
                    |- SupabaseAdapter  (main)
                    |- DirectAdapter    (planned)
                    |- MemoryAdapter    (tests)
```

The UI never talks to the network. `Store` stamps each write and flags it dirty. `SyncEngine` pushes
dirty rows and pulls newer ones through whichever adapter is active.

## Data model

Every record has `id` (UUID), `updatedAt`, `deletedAt`, `deviceId`.

- **Course**: `name`, `color`.
- **Note**: `title`, `body` (Markdown), `courseId`, `tags`, `pinned`.
- **CalEvent**: `title`, `description`, `start`, `end`, `allDay`, `courseId`, `noteId`.
- **FileRecord**: `name`, `mime`, `size`, `storagePath`, `courseId`, `noteId`. The bytes live in a
  separate local `blobs` table and in the `files` storage bucket; they are not part of the row.

Times are epoch milliseconds. All-day events use local midnight to the end of the last day.

## Security

- Row level security on every table: a user can only see rows where `user_id = auth.uid()`.
- Files are in a private bucket, under a folder named after the user id, with matching policies.
- The Supabase anon key is public by design; the policies are the protection. The service role key
  is never used in the app and never committed.
- Data is not end-to-end encrypted. Anyone with access to the Supabase project can read it. This is
  acceptable for personal use; revisit before distributing.

## Known limits

- Android PWAs can show notifications, but scheduled reminders with the app closed are less
  reliable than in a native app.
- Concurrent edits to the same note keep the later one whole; there is no text-level merge.
- Large files go through the browser. A size limit is enforced by the Supabase plan.

## Repeating events

- Repeats: daily, weekly, monthly, yearly, with an optional last day. A monthly event on the 31st falls on the last day of shorter months.
- Editing or deleting a repeating event changes the whole series. Skipping a single day is not supported.
- `.ics` import and export read `FREQ` and `UNTIL`. Rules with `BYDAY`, `COUNT` or an interval above 1 are imported as a single event, and the app says so.
