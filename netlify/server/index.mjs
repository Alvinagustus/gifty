import http from "node:http";
import path from "node:path";
import { WebSocketServer } from "ws";
import { getContext, onHealthCheck, onShutdown } from "@netlify/server";
import { createApp } from "../../server/app.mjs";
import { createRoomManager } from "../../server/roomManager.mjs";
import { createStorage } from "../../server/storage.mjs";

export const config = {
  path: ["/api/*", "/ws"],
  includedFiles: ["../../client/dist/index.html"],
};

const MAX_WS_CLIENTS = 200;
const PRE_CLOSE_FLUSH_TIMEOUT_MS = 5000;
const FORCE_CLOSE_TIMEOUT_MS = 2000;

const storage = createStorage();
const roomManager = createRoomManager({ storage });

function runInBackground(promise) {
  try {
    getContext()?.waitUntil?.(Promise.resolve(promise));
  } catch {
    // getContext() throws outside Netlify Server request context (local node / WS handlers)
  }
}

const app = createApp({
  storage,
  roomManager,
  distDir: path.resolve(import.meta.dirname, "../../client/dist"),
  runInBackground,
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
    ws.close(1011, "Internal server error");
  });
});

function withTimeout(promise, timeoutMs) {
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(resolve, timeoutMs);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function closeWebSocketServer() {
  return new Promise((resolve) => {
    const forceTimer = setTimeout(() => {
      for (const client of wss.clients) client.terminate();
      resolve();
    }, FORCE_CLOSE_TIMEOUT_MS);

    wss.close(() => {
      clearTimeout(forceTimer);
      resolve();
    });
  });
}

function closeHttpServer() {
  server.closeIdleConnections();
  return new Promise((resolve) => {
    if (!server.listening) return resolve();
    server.close(() => resolve());
  });
}

let shutdownPromise = null;

function shutdownHandler({ drained = Promise.resolve() } = {}) {
  shutdownPromise ??= (async () => {
    roomManager.clearAllDemoTimers();

    // Clients reconnect to the new instance the moment they see 1012, so rooms must
    // already be readable from Blobs by then.
    await withTimeout(storage.flushAll(), PRE_CLOSE_FLUSH_TIMEOUT_MS);
    for (const client of wss.clients) {
      if (client.readyState === client.OPEN) {
        client.close(1012, "Server restarting");
      }
    }

    await drained;
    await closeWebSocketServer();
    await storage.flushAll();
    await closeHttpServer();
  })();
  return shutdownPromise;
}

onShutdown(shutdownHandler);
onHealthCheck(() => ({
  utilization: {
    ws_slots: Math.min(1, wss.clients.size / MAX_WS_CLIENTS),
  },
  namedMetrics: {
    ws_clients: wss.clients.size,
    rooms_cached: storage.getCachedCount(),
  },
}));

const port = process.env.PORT ? Number(process.env.PORT) : NaN;
server.listen(Number.isFinite(port) ? port : 3000, () => {
  console.log(`[gifty] Listening on port ${server.address().port}`);
});

export { server, wss, storage, roomManager, shutdownHandler };
