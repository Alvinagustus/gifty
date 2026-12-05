# gifty. — Real-Time Collaborative Group Gifting & Split App

> Built for **Netlify Unwrapped — Week 1 (Gifting)** using **Netlify Server** (persistent Node.js + WebSockets + server-side OpenGraph scraper + `@netlify/blobs` persistence).

## What It Does
**gifty.** is a zero-signup, real-time collaborative gift table where friends can:
- **Tear off a Gift Table** in seconds (recipient, occasion, target budget, shareable `#ROOM-CODE` link).
- **Pin Ideas Like Index Cards** with server-side URL metadata scraping (`/api/scrape?url=...` with anti-SSRF DNS checks and 3-second fallback), custom categories, and editorial margin notes.
- **Upvote & Rubber-Stamp Vetoes** (`ALREADY OWNS`, `TOO CLUTTERY`, `OVER BUDGET`) synced live across every open screen via WebSockets (`/ws`).
- **Split the Thermal Receipt Live** with cent-exact math, clickable `"I'M IN"` / `"OUT"` toggles, custom pledges, and 1-click **Copy Split Summary** for WhatsApp / iMessage.
- **1-Click Live Demo Room** spawning 3 simulated teammates (*Maya, Sam, Jordan*) over real server-side WebSocket broadcasts.

## Architecture (Netlify Server)
- `netlify/server/index.mjs` — Single Netlify Server entry file (Express + `ws` on `process.env.PORT`, `@netlify/server` `onShutdown` closing sockets with `1012`, `waitUntil` snapshots to `@netlify/blobs`).
- `server/` — Room state & split math (`roomManager.mjs`), SSRF-safe OpenGraph scraper (`scraper.mjs`), and serialized `@netlify/blobs` persistence (`storage.mjs`).
- `client/` — React + Vite + Tailwind CSS frontend built to `client/dist/`.

## Local Development & Verification
Requires **Node.js 24+**.

```bash
npm install
npm run build
npm start          # http://localhost:3000
npm run test:unit  # Server, SSRF, split math & WS lifecycle tests
npm run test:e2e   # Desktop & mobile Playwright E2E checks
```
