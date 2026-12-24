import crypto from "node:crypto";
import { computeSplit, selectActiveGift } from "../shared/giftRules.mjs";
import {
  DEMO_ROUNDS,
  applyDemoStep,
  buildHostFriend,
  buildSeedFriends,
  buildSeedPitches,
} from "./demoContent.mjs";
import {
  generateBase32Token,
  hashClientToken,
  makeMemberId,
  resolveMemberId,
} from "./identity.mjs";
import { applyRoomEvent } from "./roomEvents.mjs";
import { cleanText, sanitizeRoomForPublic, upsertFriend } from "./roomModel.mjs";

export { computeSplit, selectActiveGift as getSelectedGift } from "../shared/giftRules.mjs";

const CANONICAL_DEMO_CODE = "ALEX-88";
const WS_OPEN = 1;

export function createRoomManager({ storage }) {
  const roomSockets = new Map(); // Map<roomCode, Set<WebSocket>>
  const clientSockets = new Map(); // Map<roomCode, Map<clientId, Set<WebSocket>>>
  const botRounds = new Map(); // Map<roomCode, number>
  const roomDemoTimers = new Map(); // Map<roomCode, Set<Timeout>>

  storage.setPinnedChecker?.((code) => getClientsOnline(code) > 0);

  function getClientsOnline(roomCode) {
    return roomSockets.get(roomCode)?.size || 0;
  }

  function buildSyncPayload(room, selfMemberId = undefined) {
    const publicRoom = sanitizeRoomForPublic(room);
    const selected = selectActiveGift(publicRoom.pitches);
    const payload = {
      room: publicRoom,
      split: computeSplit(selected ? selected.price : 0, publicRoom.friends),
      clientsOnline: getClientsOnline(publicRoom.code),
    };
    if (selfMemberId) {
      payload.selfMemberId = selfMemberId;
    }
    return payload;
  }

  function sendJson(ws, message) {
    if (ws.readyState === WS_OPEN) {
      ws.send(JSON.stringify(message));
    }
  }

  function sendError(ws, message) {
    sendJson(ws, { type: "ERROR", payload: { message } });
  }

  function rejectRoomNotFound(ws) {
    sendError(ws, "Room not found");
    ws.close(4004, "Room not found");
  }

  function broadcastToRoom(roomCode, message) {
    const sockets = roomSockets.get(roomCode);
    if (!sockets) return;
    const raw = JSON.stringify(message);
    for (const sock of sockets) {
      if (sock.readyState === WS_OPEN) {
        sock.send(raw);
      }
    }
  }

  function broadcastSyncState(room) {
    broadcastToRoom(room.code, {
      type: "SYNC_STATE",
      payload: buildSyncPayload(room),
    });
  }

  function broadcastPresence(room) {
    broadcastToRoom(room.code, {
      type: "PRESENCE_UPDATE",
      payload: {
        friends: room.friends,
        clientsOnline: getClientsOnline(room.code),
        tickerLog: room.tickerLog,
      },
    });
  }

  function commitAndBroadcast(room, { presence = false } = {}) {
    room.updatedAt = new Date().toISOString();
    storage.saveRoom(room);
    if (presence) broadcastPresence(room);
    broadcastSyncState(room);
  }

  function clearRoomDemoTimers(roomCode) {
    for (const timer of roomDemoTimers.get(roomCode) || []) {
      clearTimeout(timer);
    }
    roomDemoTimers.delete(roomCode);
  }

  function clearAllDemoTimers() {
    for (const roomCode of [...roomDemoTimers.keys()]) {
      clearRoomDemoTimers(roomCode);
    }
  }

  function triggerDemoBots(roomCode) {
    clearRoomDemoTimers(roomCode);
    const round = botRounds.get(roomCode) || 0;
    botRounds.set(roomCode, round + 1);

    const timers = new Set();
    roomDemoTimers.set(roomCode, timers);
    for (const step of DEMO_ROUNDS[round % DEMO_ROUNDS.length]) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        try {
          applyDemoStep(room, step);
          commitAndBroadcast(room, { presence: true });
        } catch (err) {
          console.error(`[roomManager] Demo step failed for ${roomCode}:`, err);
        }
      }, step.delayMs);
      timers.add(timer);
    }
  }

  async function isCodeTaken(code) {
    if (storage.hasCachedRoom(code)) return true;
    try {
      return Boolean(await storage.getRoom(code));
    } catch {
      // Codes carry 40 random bits, so an unreadable store is no reason to block creation
      return false;
    }
  }

  async function generateUniqueCode(seedDemo = false) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const token = generateBase32Token(8);
      const candidate = seedDemo
        ? `DEMO-${token}`
        : `${token.slice(0, 4)}-${token.slice(4)}`;
      if (!(await isCodeTaken(candidate))) return candidate;
    }
    const fallback = generateBase32Token(10);
    return seedDemo ? `DEMO-${fallback}` : `${fallback.slice(0, 5)}-${fallback.slice(5)}`;
  }

  async function createRoom(input = {}) {
    const seedDemo = Boolean(input.seedDemo);
    const hostName = cleanText(input.hostName, 40, "You");
    const hostSecretToken =
      cleanText(input.clientId, 128) || `host-${crypto.randomUUID()}`;
    const hostMemberId = makeMemberId();
    const rawBudget = Number(input.targetBudget);

    const code = await generateUniqueCode(seedDemo);
    const now = new Date().toISOString();
    const room = {
      code,
      isDemo: seedDemo,
      title: cleanText(
        input.title,
        120,
        seedDemo ? "Alex's 28th Birthday" : "Maya's Housewarming"
      ),
      occasion: cleanText(input.occasion, 40, "Birthday"),
      targetBudget:
        Number.isFinite(rawBudget) && rawBudget >= 10 ? Math.round(rawBudget) : 90,
      createdAt: now,
      updatedAt: now,
      _tokenToMember: { [hashClientToken(hostSecretToken)]: hostMemberId },
      pitches: seedDemo ? buildSeedPitches(hostMemberId, hostName) : [],
      friends: seedDemo
        ? buildSeedFriends(hostMemberId, hostName)
        : [buildHostFriend(hostMemberId, hostName)],
      tickerLog: seedDemo
        ? `Live demo table #${code} ready • Pitch, stamp & split live`
        : `Created fresh table #${code} • Ready for pitches`,
    };

    const persistPromise = storage.saveRoom(room);
    return {
      room: sanitizeRoomForPublic(room),
      selfMemberId: hostMemberId,
      persistPromise,
    };
  }

  function buildCanonicalDemoRoom() {
    const now = new Date().toISOString();
    const seedHostId = makeMemberId();
    return {
      code: CANONICAL_DEMO_CODE,
      isDemo: true,
      title: "Alex's 28th Birthday",
      occasion: "Birthday",
      targetBudget: 90,
      createdAt: now,
      updatedAt: now,
      _tokenToMember: {},
      pitches: buildSeedPitches(seedHostId, "You"),
      friends: buildSeedFriends(seedHostId, "You"),
      tickerLog: `Connected to room #${CANONICAL_DEMO_CODE} • 2 friends on the table`,
    };
  }

  async function getOrSeedRoom(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return { room: null, seededPromise: null };

    const existing = await storage.getRoom(code);
    // Another request may have seeded the room while this read was pending
    const room = existing || storage.getCachedRoom(code);
    if (room || code !== CANONICAL_DEMO_CODE) {
      return { room, seededPromise: null };
    }

    const seededPromise = storage.saveRoom(buildCanonicalDemoRoom());
    return { room: storage.getCachedRoom(code), seededPromise };
  }

  function handleWsMessage(ws, { roomCode, clientId }, rawData) {
    // A closing socket belongs to a client that is already reconnecting elsewhere
    if (ws.readyState !== WS_OPEN) return;

    const room = storage.getCachedRoom(roomCode);
    if (!room) return sendError(ws, "Room not found");

    let msg;
    try {
      msg = JSON.parse(String(rawData));
    } catch {
      return sendError(ws, "Invalid JSON message");
    }
    if (!msg || typeof msg.type !== "string") {
      return sendError(ws, "Missing message type");
    }

    if (msg.type === "TRIGGER_DEMO_BOTS") {
      if (!room.isDemo) {
        return sendError(ws, "Demo bots are only available in demo rooms");
      }
      return triggerDemoBots(roomCode);
    }

    const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : {};
    const result = applyRoomEvent(room, { type: msg.type, payload, clientId });
    if (!result) return;
    if (result.error) return sendError(ws, result.error);
    commitAndBroadcast(room, result);
  }

  function trackSocket(ws, roomCode, clientId) {
    if (!roomSockets.has(roomCode)) {
      roomSockets.set(roomCode, new Set());
      clientSockets.set(roomCode, new Map());
    }
    roomSockets.get(roomCode).add(ws);

    const clientsInRoom = clientSockets.get(roomCode);
    if (!clientsInRoom.has(clientId)) {
      clientsInRoom.set(clientId, new Set());
    }
    clientsInRoom.get(clientId).add(ws);
  }

  /** Returns true when this was the client's last open socket in the room. */
  function untrackSocket(ws, roomCode, clientId) {
    const socketsInRoom = roomSockets.get(roomCode);
    const clientsInRoom = clientSockets.get(roomCode);
    const socketsOfClient = clientsInRoom?.get(clientId);

    socketsInRoom?.delete(ws);
    socketsOfClient?.delete(ws);
    const isLastForClient = socketsOfClient?.size === 0;
    if (isLastForClient) clientsInRoom.delete(clientId);
    if (socketsInRoom?.size === 0) {
      roomSockets.delete(roomCode);
      clientSockets.delete(roomCode);
    }
    return isLastForClient;
  }

  function handleWsClose(ws, { roomCode, clientId }) {
    const isLastForClient = untrackSocket(ws, roomCode, clientId);
    const room = storage.getCachedRoom(roomCode);
    if (!room) return;

    if (isLastForClient) {
      // Presence is reset on load, so it stays in memory. Writing it here would let a
      // server that is being replaced overwrite changes already saved by its successor.
      const friend = room.friends.find((f) => f.id === clientId);
      if (friend) friend.online = false;
    }
    broadcastPresence(room);
  }

  async function handleWsConnection(ws, req) {
    ws.on("error", (err) => {
      console.error("[ws] Socket error:", err?.message || err);
    });

    let params;
    try {
      params = new URL(req.url || "/ws", "http://localhost").searchParams;
    } catch {
      return rejectRoomNotFound(ws);
    }

    const roomCode = String(params.get("room") || "").trim().toUpperCase();
    const { room: fetchedRoom } = await getOrSeedRoom(roomCode);
    if (!fetchedRoom) return rejectRoomNotFound(ws);
    if (ws.readyState !== WS_OPEN) return;

    // Re-read from cache after await so concurrent connections share the latest snapshot
    const room = storage.getCachedRoom(roomCode) || fetchedRoom;
    // Map secret client token to an opaque public memberId (never leaks credential)
    const clientId = resolveMemberId(
      room,
      cleanText(params.get("clientId"), 128) || `guest-${crypto.randomUUID()}`
    );
    const session = { roomCode, clientId };
    trackSocket(ws, roomCode, clientId);

    const existingFriend = room.friends.find((f) => f.id === clientId);
    upsertFriend(room, {
      id: clientId,
      name: existingFriend?.name || cleanText(params.get("name"), 40, "You"),
      isIn: existingFriend ? existingFriend.isIn : false,
      online: true,
    });
    room.updatedAt = new Date().toISOString();
    storage.saveRoom(room);

    sendJson(ws, {
      type: "SYNC_STATE",
      payload: buildSyncPayload(room, clientId),
    });
    broadcastPresence(room);

    ws.on("message", (data) => handleWsMessage(ws, session, data));
    ws.on("close", () => handleWsClose(ws, session));
  }

  return {
    createRoom,
    getOrSeedRoom,
    handleWsConnection,
    clearAllDemoTimers,
    clearRoomDemoTimers,
    getClientsOnline,
    buildSyncPayload,
  };
}
