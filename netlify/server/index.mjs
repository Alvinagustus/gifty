import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import express from "express";
import { WebSocketServer } from "ws";
import { getContext, onShutdown } from "@netlify/server";
import { createStorage } from "../../server/storage.mjs";
import { createRoomManager } from "../../server/roomManager.mjs";
import {
  InvalidUrlError,
  SsrfError,
  scrapeMetadata,
} from "../../server/scraper.mjs";

export const config = {
  includedFiles: ["../../client/dist/index.html"],
};

const distDir = path.resolve(import.meta.dirname, "../../client/dist");

const storage = createStorage();
const roomManager = createRoomManager({ storage });

function runWaitUntil(promise) {
  try {
    const ctx = getContext();
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(Promise.resolve(promise));
    }
  } catch {
    // getContext() throws outside Netlify Server request context (local node / WS handlers)
  }
  return promise;
}

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb" }));

app.use((err, _req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({ error: "Invalid JSON body" });
  }
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Payload too large" });
  }
  return next(err);
});

app.get("/api/health", (_req, res) => {
  res.json({
    ok: true,
    service: "gifty",
    roomsCached: storage.getCachedCount(),
  });
});

app.post("/api/rooms", async (req, res, next) => {
  try {
    const { room, persistPromise } = await roomManager.createRoom(req.body || {});
    runWaitUntil(persistPromise);
    res.status(201).json(room);
  } catch (err) {
    next(err);
  }
});

app.get("/api/rooms/:code", async (req, res, next) => {
  try {
    const normalizedCode = String(req.params.code || "").trim().toUpperCase();
    const { room, seededPromise } = await roomManager.getOrSeedRoom(normalizedCode);
    if (seededPromise) {
      runWaitUntil(seededPromise);
    }
    if (!room) {
      return res.status(404).json({ error: "Room not found", code: normalizedCode });
    }
    return res.json(room);
  } catch (err) {
    return next(err);
  }
});

app.get("/api/scrape", async (req, res) => {
  const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
  if (!rawUrl) {
    return res.status(400).json({ error: "Missing url parameter" });
  }

  try {
    const metadata = await scrapeMetadata(rawUrl);
    return res.json(metadata);
  } catch (err) {
    if (err instanceof InvalidUrlError || err instanceof SsrfError) {
      return res.status(400).json({ error: err.message });
    }
    console.error("[api/scrape] Unexpected error:", err);
    return res.status(500).json({ error: "Failed to scrape metadata" });
  }
});

app.use("/api", (_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(express.static(distDir));

app.use((req, res, next) => {
  if (req.method !== "GET" || req.path.startsWith("/api/") || req.path === "/ws") {
    return next();
  }
  const indexPath = path.join(distDir, "index.html");
  if (fs.existsSync(indexPath)) {
    return res.sendFile(indexPath);
  }
  return res.status(404).send("Not found");
});

const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: "/ws",
  maxPayload: 64 * 1024,
});

wss.on("connection", (ws, req) => {
  roomManager.handleWsConnection(ws, req).catch((err) => {
    console.error("[ws] Connection handler error:", err);
    try {
      ws.close(1011, "Internal server error");
    } catch {
      // ignore close error
    }
  });
});

let shutdownPromise = null;

async function shutdownHandler({ drained = Promise.resolve() } = {}) {
  if (shutdownPromise) return shutdownPromise;
  shutdownPromise = (async () => {
    roomManager.clearAllDemoTimers();

    for (const client of wss.clients) {
      if (client.readyState === 1) {
        client.close(1012, "Server restarting");
      }
    }

    await Promise.resolve(drained);
    await storage.flushAll();

    await new Promise((resolve) => {
      const forceTimer = setTimeout(() => {
        for (const client of wss.clients) {
          try {
            client.terminate();
          } catch {
            // ignore
          }
        }
        resolve();
      }, 2000);
      forceTimer.unref?.();

      wss.close(() => {
        clearTimeout(forceTimer);
        resolve();
      });
    });

    server.closeIdleConnections?.();
    await new Promise((resolve) => {
      if (!server.listening) return resolve();
      server.close(() => resolve());
    });
  })();
  return shutdownPromise;
}

onShutdown(shutdownHandler);

const rawPort = process.env.PORT;
const port =
  rawPort !== undefined && rawPort !== "" && Number.isFinite(Number(rawPort))
    ? Number(rawPort)
    : 3000;
server.listen(port, () => {
  console.log(`[gifty] Listening on port ${port}`);
});

export { server, wss, storage, roomManager, shutdownHandler };
