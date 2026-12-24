import { getStore } from "@netlify/blobs";

export function sanitizeStoreName(contextName = process.env.CONTEXT || "dev") {
  const cleanContext = String(contextName || "dev")
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "") || "dev";
  return `gifty-rooms-${cleanContext}`.slice(0, 64);
}

function isMissingBlobsEnvError(err) {
  if (!err) return false;
  const name = err.name || "";
  const msg = String(err.message || "");
  return (
    name === "MissingBlobsEnvironmentError" ||
    msg.includes("MissingBlobsEnvironmentError") ||
    msg.includes("environment has not been configured")
  );
}

/** The room may exist but could not be read; callers must not treat it as missing. */
export class StorageReadError extends Error {
  constructor(code, cause) {
    super(`Failed to read room ${code}`, { cause });
    this.name = "StorageReadError";
  }
}

const MAX_CACHED_ROOMS = 500;

export function createStorage(options = {}) {
  const roomsCache = new Map();
  const inFlightByRoom = new Map();
  const pendingReads = new Map();
  const dirtyRooms = new Set();
  const failedRooms = new Set();
  let pinnedChecker = typeof options.isRoomPinned === "function" ? options.isRoomPinned : null;

  function setPinnedChecker(fn) {
    pinnedChecker = typeof fn === "function" ? fn : null;
  }

  function setCachedRoom(code, snapshot) {
    if (roomsCache.has(code)) {
      roomsCache.delete(code);
    }
    roomsCache.set(code, snapshot);
    if (roomsCache.size > MAX_CACHED_ROOMS) {
      for (const candidate of roomsCache.keys()) {
        if (roomsCache.size <= MAX_CACHED_ROOMS) break;
        if (
          candidate === code ||
          inFlightByRoom.has(candidate) ||
          (pinnedChecker && pinnedChecker(candidate))
        ) {
          continue;
        }
        roomsCache.delete(candidate);
      }
    }
  }

  const storeName = options.storeName || sanitizeStoreName(options.context);
  let injectedStore = options.store ?? null;
  let blobsStore = null;
  let blobsDisabled = false;
  let loggedFallback = false;

  function disableBlobsOnce(err) {
    blobsDisabled = true;
    blobsStore = null;
    if (!loggedFallback) {
      loggedFallback = true;
      console.warn(
        `[storage] Netlify Blobs unavailable (${err?.name || "local mode"}); using in-memory room cache.`
      );
    }
  }

  function resolveStore() {
    if (injectedStore) return injectedStore;
    if (blobsDisabled) return null;
    if (blobsStore) return blobsStore;
    try {
      blobsStore = getStore({ name: storeName, consistency: "strong" });
      return blobsStore;
    } catch (err) {
      if (isMissingBlobsEnvError(err)) {
        disableBlobsOnce(err);
        return null;
      }
      throw err;
    }
  }

  function triggerWrite(code) {
    if (!resolveStore()) {
      dirtyRooms.delete(code);
      return Promise.resolve();
    }

    if (inFlightByRoom.has(code)) {
      dirtyRooms.add(code);
      return inFlightByRoom.get(code);
    }

    const run = (async () => {
      await Promise.resolve();
      try {
        do {
          dirtyRooms.delete(code);
          const snapshot = roomsCache.get(code);
          if (!snapshot) break;

          const activeStore = resolveStore();
          if (!activeStore) break;

          try {
            await activeStore.setJSON(code, snapshot);
            failedRooms.delete(code);
          } catch (err) {
            if (!injectedStore && isMissingBlobsEnvError(err)) {
              disableBlobsOnce(err);
              failedRooms.delete(code);
              break;
            }
            failedRooms.add(code);
            console.error(`[storage] Failed to persist room ${code}:`, err);
            break;
          }
        } while (dirtyRooms.has(code));
      } finally {
        inFlightByRoom.delete(code);
      }
    })();

    inFlightByRoom.set(code, run);
    return run;
  }

  async function getRoom(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return null;

    if (roomsCache.has(code)) {
      return roomsCache.get(code);
    }

    // Share one read per room so a slower duplicate can't replace newer cached state
    if (!pendingReads.has(code)) {
      pendingReads.set(
        code,
        readRoom(code).finally(() => pendingReads.delete(code))
      );
    }
    return pendingReads.get(code);
  }

  async function readRoom(code) {
    const activeStore = resolveStore();
    if (!activeStore) return null;

    let data;
    try {
      data = await activeStore.get(code, { type: "json" });
    } catch (err) {
      if (!injectedStore && isMissingBlobsEnvError(err)) {
        disableBlobsOnce(err);
        return null;
      }
      console.error(`[storage] Failed to read room ${code}:`, err);
      throw new StorageReadError(code, err);
    }

    // The room may have been saved locally while the read was pending
    if (roomsCache.has(code)) return roomsCache.get(code);
    if (!data || typeof data !== "object") return null;

    // Clear stale ephemeral presence loaded from durable storage on cold start
    if (Array.isArray(data.friends)) {
      data.friends = data.friends.map((f) => ({ ...f, online: false }));
    }
    setCachedRoom(code, data);
    return data;
  }

  function getCachedRoom(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    return code ? roomsCache.get(code) || null : null;
  }

  function saveRoom(room) {
    if (!room || !room.code) {
      return Promise.resolve();
    }
    const code = String(room.code).trim().toUpperCase();
    const snapshot = structuredClone({ ...room, code });
    setCachedRoom(code, snapshot);
    return triggerWrite(code);
  }

  async function flushAll() {
    // Re-queue any transient write failures once during shutdown flush
    for (const code of [...failedRooms]) {
      failedRooms.delete(code);
      if (roomsCache.has(code)) {
        dirtyRooms.add(code);
      }
    }
    while (inFlightByRoom.size > 0 || dirtyRooms.size > 0) {
      for (const code of [...dirtyRooms]) {
        if (!inFlightByRoom.has(code)) {
          triggerWrite(code);
        }
      }
      const pending = [...inFlightByRoom.values()];
      if (pending.length > 0) {
        await Promise.allSettled(pending);
      }
    }
  }

  function getCachedCount() {
    return roomsCache.size;
  }

  function hasCachedRoom(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    return Boolean(code && roomsCache.has(code));
  }

  return {
    storeName,
    roomsCache,
    getRoom,
    getCachedRoom,
    hasCachedRoom,
    saveRoom,
    flushAll,
    getCachedCount,
    setPinnedChecker,
    isBlobsEnabled: () => Boolean(injectedStore || (!blobsDisabled && resolveStore())),
  };
}
