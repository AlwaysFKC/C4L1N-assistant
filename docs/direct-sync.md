# Direct phone-to-PC sync (planned)

The cloud server stays the main path. Direct sync is an extra for when you want to move data
without internet or without trusting a server with it. Nothing here is built yet; this is the plan,
and the code is already shaped for it (`SyncAdapter`, merge rule, soft deletes).

## Transport options

| Option | Works from an HTTPS PWA | Needs | Verdict |
|---|---|---|---|
| HTTP on the LAN (PC runs a small server) | No. Browsers block an HTTPS page from calling plain HTTP on another host. | A PC helper app, local certificates | Rejected for the PWA. |
| WebRTC data channel | Yes | A way to exchange the connection offer and answer once | Chosen. |
| Bluetooth / Wi-Fi Direct | Limited browser support | | Not now. |

## Pairing

1. PC shows a QR code with the WebRTC offer, plus a short code to type if the camera is not usable.
2. Phone scans it and shows its answer as a QR code, which the PC scans (or paste the text).
3. Both sides store a peer id and a shared secret to authenticate later sessions.

The offer and answer are exchanged by hand, so no signaling server is needed. On the same Wi-Fi the
connection is direct. Across networks WebRTC needs a STUN or TURN server; that part stays optional.

## Protocol

Both devices are peers; there is no server role. Over the data channel:

1. Each side sends `hello { deviceId, protocol, cursors }`.
2. For each table, a side sends the rows it holds whose `updatedAt` is at or after the cursor the
   other side reported, in batches. The cursor is the highest `updatedAt` seen from that peer, minus a
   small overlap. Re-sending rows is harmless because merging is idempotent.
3. The receiver merges with the same `compareVersion` rule and acknowledges the batch.
4. File bytes are requested on demand by `storagePath`, the same as with the cloud.

## Fit with the existing code

`SyncEngine` talks to one `SyncAdapter`. A `DirectAdapter` would present the peer as an adapter:
`pull` asks the peer for rows after the cursor, `push` sends rows, `putBlob` and `getBlob` move files.
The engine could run against the cloud adapter and the direct adapter in turn. The engine needs one
change before that: cursors are stored per adapter (`cursor:<adapter>:<table>`) instead of per table.

## Security

- Every message is authenticated with the pairing secret; unpaired peers are rejected.
- WebRTC data channels are encrypted in transit (DTLS).
- Deleting a peer in Settings removes its secret.

## Open questions

- Who initiates when both are online at once? Suggestion: the lower device id.
- Should direct sync also run while the cloud is configured? Suggestion: yes, cloud first.
