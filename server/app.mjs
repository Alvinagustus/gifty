import fs from "node:fs";
import path from "node:path";
import express from "express";
import { createRateLimiter } from "./rateLimit.mjs";
import { sanitizeRoomForPublic } from "./roomModel.mjs";
import { InvalidUrlError, SsrfError, scrapeMetadata } from "./scraper.mjs";
import { StorageReadError } from "./storage.mjs";

function toErrorResponse(err) {
  if (err instanceof InvalidUrlError || err instanceof SsrfError) {
    return [400, err.message];
  }
  if (err instanceof StorageReadError) {
    return [503, "Could not load this table right now; please try again."];
  }
  if (err?.type === "entity.parse.failed") return [400, "Invalid JSON body"];
  if (err?.type === "entity.too.large") return [413, "Payload too large"];
  if (err?.status >= 400 && err?.status < 500) return [err.status, "Bad request"];
  return [500, "Internal server error"];
}

export function createApp({ storage, roomManager, distDir, runInBackground }) {
  const app = express();
  const limit = createRateLimiter();

  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.use(express.json({ limit: "64kb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "gifty",
      roomsCached: storage.getCachedCount(),
    });
  });

  app.post(
    "/api/rooms",
    limit("rooms", 60, "Too many rooms created; please wait a moment."),
    async (req, res, next) => {
      try {
        const { room, persistPromise } = await roomManager.createRoom(req.body || {});
        runInBackground(persistPromise);
        res.status(201).json(room);
      } catch (err) {
        next(err);
      }
    }
  );

  app.get("/api/rooms/:code", async (req, res, next) => {
    try {
      const code = req.params.code.trim().toUpperCase();
      const { room, seededPromise } = await roomManager.getOrSeedRoom(code);
      if (seededPromise) runInBackground(seededPromise);
      if (!room) {
        return res.status(404).json({ error: "Room not found", code });
      }
      return res.json(sanitizeRoomForPublic(room));
    } catch (err) {
      return next(err);
    }
  });

  app.get(
    "/api/scrape",
    limit("scrape", 40, "Too many scrape requests; please slow down."),
    async (req, res, next) => {
      const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
      if (!rawUrl) {
        return res.status(400).json({ error: "Missing url parameter" });
      }
      try {
        return res.json(await scrapeMetadata(rawUrl));
      } catch (err) {
        return next(err);
      }
    }
  );

  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // In production Netlify's CDN serves these files; this covers local `npm start`
  app.use(express.static(distDir));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path === "/ws") return next();
    const indexPath = path.join(distDir, "index.html");
    if (fs.existsSync(indexPath)) return res.sendFile(indexPath);
    return res.status(404).send("Not found");
  });

  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    const [status, message] = toErrorResponse(err);
    if (status >= 500) {
      console.error(`[http] ${req.method} ${req.path} failed:`, err);
    }
    return res.status(status).json({ error: message });
  });

  return app;
}
