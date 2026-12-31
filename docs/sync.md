# Sync

## Rules

1. **Local first.** The UI reads and writes the local database only.
2. **Stamp on write.** `Store` sets `updatedAt` (never lower than the previous value plus one),
   `deviceId`, and `dirty = 1`.
3. **Last write wins.** Two versions of a record are ordered by `updatedAt`, then by `deviceId`
   as a tie break (`src/core/merge.ts`). Every device reaches the same winner without talking to
   the others. The Postgres trigger `c4_guard` implements the same order, so a stale push is ignored.
4. **Deletes are changes.** A deleted record keeps its row with `deletedAt` set.

## One sync run

For each table, in order (courses, notes, events, files):

1. **Push.** Read rows with `dirty = 1`, upload file bytes first for the `files` table, send rows in
   batches of 100, then clear `dirty` only if the row was not edited during the push.
2. **Pull.** Ask the adapter for rows after the stored cursor, apply the ones that win the merge,
   store the new cursor.

Runs are triggered by a local edit (1.5 s debounce), the `online` event, the tab becoming visible,
and a 30 s timer. Overlapping triggers collapse into one extra run.

## Cursor

Cursors are stored per adapter id (for example `supabase:<user id>`), so signing in with another account starts from zero.

The server sets `server_updated_at` on every write. The pull cursor is that timestamp. Because a
row can commit slightly after a later one, the final page of each pull moves the cursor back 5 s.
Re-reading rows is harmless since merging is idempotent.

## Files

Bytes are uploaded to storage at `<user id>/<file id>`. Other devices get the metadata row first and
download the bytes on demand (`SyncEngine.getFileBlob`), then keep a local copy.

## Adding a transport

Implement `SyncAdapter` (`src/sync/adapter.ts`): `pull`, `push`, `putBlob`, `getBlob`, `removeBlob`.
Requirements:

- `push` is idempotent and ignores rows older than what the remote has.
- `pull` may return rows the caller already has.

A direct adapter would let the PC expose its own database to the phone over the LAN or WebRTC and
reuse the engine unchanged. Check `MemoryAdapter` for a small reference implementation, and
`src/sync/sync.test.ts` for the convergence tests a new adapter should also pass.
