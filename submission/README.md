# CampusConnect — Decentralised P2P Student Network

A premium, responsive student community web app for exchanging study notes, books, lost-and-found notices and academic doubts. Devices exchange posts directly using WebRTC via Trystero. Each browser keeps its own persistent copy in IndexedDB.

## Important assignment compliance

This project follows the supplied P2P assignment rule: **no application server or central database stores or forwards student posts**.

- **WebRTC / Trystero:** discovers peers through public signaling relays and carries app data peer-to-peer.
- **IndexedDB:** local browser database on each student's device. It is not a shared backend database.
- **LocalStorage:** stores the display name on the current device.
- **GitHub Pages:** hosts only static application files.

A public signaling relay is still used to introduce peers. It is not an application backend. WebRTC may use STUN and, in some network configurations, TURN infrastructure; a TURN fallback can relay encrypted traffic. The project does not operate its own TURN server.

## Features

- Community feed with categories: study notes, books, lost & found, doubts and other.
- Create posts with title, description and optional response hint.
- Join a room using a shared room code; invite URL can be copied.
- Real-time peer-to-peer post sharing.
- On peer join, exchange display names and up to the latest 100 locally stored posts.
- IndexedDB persistence across refreshes on the same browser and origin.
- Duplicate post protection using unique IDs.
- Lamport-style logical counters to support deterministic ordering without relying only on device clocks.
- Input length limits, schema checks and safe text rendering (HTML is escaped).
- Responsive layout for desktop and mobile.

## Run locally

Because this uses JavaScript ES modules, serve the folder over HTTP rather than opening `index.html` as a `file://` URL.

### Option A — Python

```bash
cd CampusConnect-P2P
python3 -m http.server 8000
```

Open `http://localhost:8000` in two browser tabs or two devices on the same network (for another device, use your computer's LAN IP and ensure the firewall allows port 8000).

### Option B — VS Code

Install the **Live Server** extension, open this folder, right-click `index.html`, and choose **Open with Live Server**.

## Test peer-to-peer

1. Open the app on two devices or two separate browsers.
2. Set different display names using the avatar/profile button.
3. Enter the exact same room code on both devices (use a hard-to-guess code, e.g. `upes-cse-b4-x7k2`).
4. Click **Join room** on each device.
5. Wait for the peer count to update.
6. Create a post on one device. It should appear on the other device.
7. Refresh one device, rejoin the same room, and confirm its local posts remain.
8. For a late-join test, keep one peer online with posts, then connect a fresh browser profile to the same room. The joining peer requests recent posts from the connected peer.

Use HTTPS for deployed testing. GitHub Pages provides HTTPS.

## Deploy to GitHub Pages

1. Put the contents of this folder inside your permitted group folder, for example `submissions/group-name/`.
2. Commit and push the folder to your fork.
3. In your fork, open **Settings → Pages**.
4. Select **Deploy from a branch**, choose `main` and `/ (root)`, then save.
5. Wait for deployment. The URL will resemble:
   `https://YOUR-USERNAME.github.io/P2P_App/submissions/group-name/`
6. Open that URL on two different devices and test using the same room code.

No build step is required.

## File structure

```text
CampusConnect-P2P/
├── index.html       # Application structure
├── styles.css       # Premium responsive UI
├── app.js           # WebRTC room, sync, IndexedDB and UI logic
└── README.md        # Setup and documentation
```

## Libraries and services

- [Trystero 0.26.0](https://github.com/dmotz/trystero) — WebRTC peer discovery and data channels.
- [esm.run](https://esm.run/) — serves the pinned Trystero ES module.
- Public signaling relays and STUN/TURN infrastructure used by the Trystero/WebRTC connection process.
- Browser APIs: WebRTC, IndexedDB, LocalStorage, Clipboard API and StorageManager.
- Google Fonts: DM Sans and Manrope.

## Assignment problems addressed

| Assignment problem | Implementation |
|---|---|
| 1. Late joiners see no history | When a peer joins, devices exchange a sync request/response containing up to the latest 100 locally stored posts. |
| 2. Data lost on refresh | Posts are saved in IndexedDB and loaded again when the room is rejoined. |
| 3. Messages in the wrong order | Posts carry a Lamport-style logical counter; sorting uses counter and ID rather than trusting wall-clock time alone. |
| 4. Duplicate messages | Each post has a UUID; received IDs are tracked and already-seen posts are ignored. |
| 8. Fake identities | UI clearly treats names as display labels, not verified identities. This is a limitation, not cryptographic identity verification. |
| 9. Malicious input | Payload schema and size limits are checked; text is escaped before rendering and never inserted as raw HTML. |
| 11. Strangers in your room | Encourage long, unguessable room codes; room password is derived from the room code for signaling protection. |

### Important limitations (be transparent in the demo)

- IndexedDB is **per browser/device**. It is not a central backend database, and there is no global source of truth.
- A newly joining peer can only receive history from peers that are online and actually hold that history. The app cannot retrieve posts from offline devices.
- The latest-100 sync is a simple classroom-project strategy, not a fully conflict-free replicated database. Concurrent updates/deletes and large-scale rooms need more advanced CRDT or anti-entropy logic.
- Display names are not authenticated. Anyone who knows the room code can choose a name.
- A room code is not a perfect access-control system. Share it privately and use a unique code.
- WebRTC connectivity depends on the network. Some strict networks may require TURN; this app uses Trystero's default public discovery/connection configuration and does not guarantee every campus firewall will allow a direct connection.
- This is a small-room app. Full-mesh WebRTC is not designed for hundreds of peers.
- Data removal is local only. You cannot force an offline peer to delete its saved copy.

## Five real development/testing issues to document

Do not claim these were encountered unless your group actually reproduces them. Use this checklist during testing and write your own observed results:

1. **Module import / CDN issue:** verify the Trystero module loads over HTTPS; pin the version and inspect the browser console.
2. **Room mismatch:** peers do not meet if room codes differ; normalize room codes and share the invite URL.
3. **Refresh clears the in-memory UI:** reload from IndexedDB after joining the same room.
4. **Duplicate sync events:** the same post may arrive live and through history sync; ignore IDs already received.
5. **Different device clocks:** do not sort only by timestamps; attach a logical counter and stable ID tie-breaker.

## Suggested four-person contribution split

- Member 1 — UI design, responsive layout and accessibility.
- Member 2 — WebRTC room setup, peer discovery and connection status.
- Member 3 — IndexedDB persistence, history sync and duplicate handling.
- Member 4 — testing across devices, README, GitHub Pages deployment and integration.

Each member should make commits from their own GitHub account, as required by the assignment.

## Privacy note

Posts are shared with peers in the same room and persisted on the local device. Do not post private, sensitive or personally identifying information. WebRTC encrypts data channels in transit, but this project does not implement verified user identities or end-to-end application-level key management.
