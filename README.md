<div align="center">

<img src="client/public/favicon.svg" alt="gifty. scalloped gift seal logo" width="68" height="68" />

# gifty.

**One shared table to pick a gift they’ll actually keep.**  
*Real-time collaborative group gifting, anti-clutter rubber-stamp vetoes, and a live thermal split receipt — zero signup required.*

[![Live Demo](https://img.shields.io/badge/Live_Demo-usegifty.netlify.app-E84A27?style=for-the-badge)](https://usegifty.netlify.app)
[![Demo Video](https://img.shields.io/badge/Demo_Video-45s_Walkthrough-18181B?style=for-the-badge)](https://x.com/AlvinAgustus/status/2129093378935750797)
[![Netlify Unwrapped](https://img.shields.io/badge/Netlify_Unwrapped-Week_1_·_Gifting-2F6F4E?style=for-the-badge)](https://www.netlify.com/unwrapped/)
[![Netlify Server](https://img.shields.io/badge/Primitive-Netlify_Server-18181B?style=for-the-badge)](https://docs.netlify.com/build/server/)

</div>

---

## Why gifty.?

Coordinating a group gift inside a busy chat thread always breaks down in the same three ways:
1. **Links get buried** under dozens of unrelated messages.
2. **Clutter sneaks through** because nobody wants to be the person who shoots down a generic mug set in chat.
3. **Splitting the bill is awkward** — someone fronts the money and chases friends for Venmo math afterward.

**gifty.** turns that chaos into a tactile, zero-signup **editorial gift table**. Friends open a single `#ROOM-CODE` link, enter their name in one second, pin gift ideas like index cards, stamp out bad options (`ALREADY OWNS`, `TOO CLUTTERY`, `OVER BUDGET`), upvote top contenders, and watch the **Thermal Split Receipt** recalculate live across every open screen.

---

## 30-Second Judge Walkthrough

1. **Click `Try Live Demo Room`** on the landing page — spawns a pre-populated gift table and triggers real server-side WebSocket broadcasts from three simulated teammates (*Maya, Sam, and Jordan*) pitching, voting, and chipping in so a single judge immediately sees live multiplayer sync.
2. **Paste any product URL** into the *Typewriter Index Slot* and click **`Fetch Link Details`** to test the server-side OpenGraph & JSON-LD metadata scraper (with a 3-second timeout fallback).
3. **Vote, Stamp & Lock:** Upvote cards, stamp vetoes (`ALREADY OWNS`, `TOO CLUTTERY`, `OVER BUDGET`), add a `+ Custom` category, and click **`Lock Winner`**.
4. **Split Live:** Toggle **`I'M IN` / `OUT`** or enter custom pledge amounts on the sticky **Thermal Split Receipt**, then click **`COPY SPLIT SUMMARY`** for a WhatsApp/iMessage-ready breakdown.
5. **Test Multi-Device / Multi-Tab Sync:** Copy the `#ROOM-CODE` link from the masthead and open it in a second tab or phone — enter a display name in the quick-join bar and watch avatars, cards, and split math update in sub-50ms.

---

## Why Netlify Server Is Essential

Stateless serverless functions cannot hold live room presence or broadcast sub-50ms multiplayer updates without client polling. **gifty.** is architected specifically around **Netlify Server's persistent Node.js runtime**:

```mermaid
flowchart LR
  C1["Browser / Phone A"] <-->|"wss:// /ws"| NS
  C2["Browser / Phone B"] <-->|"wss:// /ws"| NS
  subgraph Netlify["Netlify Platform"]
    CDN["Netlify CDN\n(client/dist static assets)"]
    NS["Netlify Server\nnetlify/server/index.mjs\nExpress + ws + Room Cache"]
    BLOBS[("@netlify/blobs\nSerialized Room Snapshots")]
  end
  C1 -->|"GET /"| CDN
  NS <-->|"getContext().waitUntil()"| BLOBS
  NS -->|"GET /api/scrape\n(DNS SSRF Guard + 3s Timeout)"| WEB["Public Product URLs"]
```

### Netlify Server Capabilities Used
- **Single-Entry Persistent Runtime (`netlify/server/index.mjs`):** Self-starts Express + `ws` WebSocket server on `process.env.PORT` in `<500ms` (using `import.meta.dirname` for static/SPA resolution and zero `setInterval` keep-alives so scale-to-zero works as designed).
- **Zero-Drop Graceful Restarts (`@netlify/server` `onShutdown`):** On deploy or instance replacement, the server first flushes pending `@netlify/blobs` writes, then closes active WebSockets with close code **`1012` (`"Server restarting"`)**, so the replacement instance always reads current rooms; the client hook (`useRoomSocket.js`) detects `1012` and reconnects at **`0ms`** (with exponential backoff for network drops).
- **Hybrid Memory + `@netlify/blobs` Persistence:** Active rooms run in fast in-memory state for instant WebSocket broadcasts while serialized JSON snapshots persist to `@netlify/blobs` (`consistency: "strong"`), using `getContext().waitUntil()` on HTTP room creation/seeding and coalesced writes + `onShutdown` `flushAll()` for WebSocket mutations.
- **CDN-Level Headers (`netlify.toml`):** Static pages are served by the CDN without reaching the server, so security headers and long-lived caching for hashed assets are declared in `netlify.toml`.
- **SSRF-Hardened Server-Side Link Scraper (`/api/scrape?url=...`):** Avoids browser CORS restrictions by parsing OpenGraph and JSON-LD product metadata (`title`, `image`, `price`, `url`) with `cheerio`, enforcing DNS IP validation before fetch and across every redirect (blocking loopback, private, link-local, CGNAT, and `169.254.169.254`), a 1 MB streaming cap, and a 3-second timeout fallback.

---

## Key Features & Craft

| Area | Highlights |
| :--- | :--- |
| **Editorial Stationery UI** | Warm dot-grid paper canvas (`#F6F3EB`), crisp ink borders (`#18181B`) with offset paper shadows (`3px 3px 0px`), vermilion (`#E84A27`) & forest green (`#2F6F4E`) accents, scalloped gift-seal mark, and `Instrument Serif` + `Plus Jakarta Sans` + `JetBrains Mono` typography. |
| **Zero-Signup Multiplayer** | Instant `#ROOM-CODE` invite links, 1-step Quick Display-Name Join Bar for friends arriving via link, inline name editing in the masthead, and live online sticker avatars. |
| **3-State Gift Board** | Folder-divider filters (`ALL CARDS`, `IN CONTENTION`, `VETOED`), tilted scrapbook index cards (straightening on hover), default + `+ Custom` category tags, and diagonal rubber-stamp veto overlays. |
| **Cent-Exact Split Math** | Sticky Thermal Split Receipt computing integer-cent splits with mixed custom pledges + equal splitters, uncovered/overfunded indicators, and 1-click chat summary export. |

---

## WebSocket Event Protocol (`/ws`)

| Event | Direction | Purpose |
| :--- | :--- | :--- |
| `SYNC_STATE` | Server → Client | Hydrates full room state, pitches, friends, and cent-exact split math on join or mutation |
| `PRESENCE_UPDATE` | Server → Room | Broadcasts live online sticker avatars, ref-counted connection count, and ticker status |
| `ADD_PITCH` | Client → Server | Pins a scraped or manual gift card with category tag, price, optional thumbnail, and margin note |
| `VOTE_GIFT` | Client → Server | Toggles upvote and re-ranks contenders deterministically |
| `VETO_GIFT` | Client → Server | Applies or removes a rubber-stamp veto (`ALREADY OWNS`, `TOO CLUTTERY`, `OVER BUDGET`) |
| `TOGGLE_CHIP_IN` | Client → Server | Toggles `✓ IN` / `JOIN` or updates a custom pledge amount (self-only on real rooms) |
| `REMOVE_CONTRIBUTOR` | Client → Server | Removes yourself from the split receipt once toggled out |
| `JOIN_CONTRIBUTOR` | Client → Server | Re-joins the split receipt with a specified pledge amount |
| `LOCK_WINNER` | Client → Server | Locks/unlocks the winning gift on the Thermal Split Receipt |
| `UPDATE_NAME` | Client → Server | Updates a contributor's display name, initials, and authored cards in-place without reconnecting |
| `TRIGGER_DEMO_BOTS` | Client → Server | Runs staged server-side broadcasts from *Maya*, *Sam*, and *Jordan* |
| `ERROR` | Server → Client | Surfaces validation or room-limit errors cleanly in the live notice ticker |

---

## Project Structure

```text
gifty/
├── .github/workflows/ci.yml        # Lint, build, unit and E2E checks on every push & PR
├── netlify.toml                    # Netlify Server, build, CDN headers & SPA redirect config
├── package.json                    # Node 24+, @netlify/server, @netlify/blobs, Express, ws, React 19
├── vite.config.mjs                 # Builds client/ -> client/dist/
├── scripts/dev.mjs                 # Runs the server and Vite together for `npm run dev`
├── netlify/server/index.mjs        # Netlify Server entry: wiring, WebSocket upgrade & shutdown
├── shared/giftRules.mjs            # Winner selection & cent-exact split, used by server and client
├── server/
│   ├── app.mjs                     # Express routes & JSON error responses
│   ├── roomManager.mjs             # Room creation, WebSocket connections, presence & broadcasts
│   ├── roomEvents.mjs              # One handler per client event (add an event here)
│   ├── roomModel.mjs               # Room limits, input cleaning & friend/pitch updates
│   ├── demoContent.mjs             # Demo room seed data & simulated teammates
│   ├── identity.mjs                # Secret tokens, public member ids, room codes & badges
│   ├── rateLimit.mjs               # Per-IP request limiter
│   ├── scraper.mjs                 # Anti-SSRF DNS-validated OpenGraph/JSON-LD scraper (3s timeout)
│   └── storage.mjs                 # Serialized @netlify/blobs persistence + flushAll()
├── client/
│   ├── index.html                  # SVG favicon & OpenGraph metadata
│   ├── public/favicon.svg          # Scalloped gift-seal brand mark
│   └── src/
│       ├── App.jsx                 # Screen selection, identity & connection state
│       ├── index.css               # Colour tokens (@theme), focus & reduced-motion styles
│       ├── components/             # Landing, masthead, room view, pitch cards & split receipt
│       ├── hooks/                  # Room socket, routing, clipboard, notices & clock
│       └── utils/                  # API calls, browser storage, receipt text & formatting
└── tests/
    ├── server.test.mjs             # Split math, SSRF scraper, storage & HTTP API tests
    ├── ws-lifecycle.test.mjs       # Multi-client WS sync, refcounting & 1012 onShutdown tests
    ├── room-consistency.test.mjs   # Lost-update, failed-read, rename & full-table regressions
    ├── regression.test.mjs         # Edge-case, redirect-chain SSRF & tie-breaker regressions
    ├── client-utils.test.mjs       # Receipt text, relative time & amount parsing
    └── e2e.mjs                     # Full Desktop (1440×900) & Mobile (390×844) Playwright E2E suite
```

---

## Local Development & Verification

### Prerequisites
- **Node.js 24+** (`node -v`)
- Optional for Netlify local emulation: **Netlify CLI 27.17.0+** (`npx netlify dev`)

### Run Locally
```bash
npm install
npm run dev
# Open http://localhost:5173 (server restarts and the client hot-reloads on change)
```

To run the production build instead: `npm run build && npm start`, then open http://localhost:3000.

### Automated Verification
```bash
npm run lint        # ESLint, including React Hooks rules
npm run build       # Needed once before test:unit, which checks the built page is served
npm run test:unit   # Unit, SSRF security, split-math, auth & WebSocket lifecycle tests
npm run test:e2e    # Desktop & mobile Playwright E2E suite (auto-detects Chrome/Chromium/Edge, or set CHROME_PATH)
npm test            # Build, unit and E2E in one go
```

GitHub Actions runs the same checks on every pull request and push to `main`.
