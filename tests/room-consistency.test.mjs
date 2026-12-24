import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { createRoomManager } from "../server/roomManager.mjs";
import { createStorage } from "../server/storage.mjs";

function createFakeSocket() {
  const ws = new EventEmitter();
  ws.readyState = 1;
  ws.sent = [];
  ws.closed = null;
  ws.send = (raw) => ws.sent.push(JSON.parse(raw));
  ws.close = (code, reason) => {
    ws.readyState = 3;
    ws.closed = { code, reason };
    ws.emit("close", code, reason);
  };
  ws.push = (type, payload = {}) =>
    ws.emit("message", JSON.stringify({ type, payload }));
  ws.last = (type) => ws.sent.filter((m) => m.type === type).at(-1);
  return ws;
}

function createMemoryStore(initial = {}) {
  const persisted = new Map(Object.entries(initial));
  return {
    persisted,
    async get(key) {
      const value = persisted.get(key);
      return value ? structuredClone(value) : null;
    },
    async setJSON(key, value) {
      persisted.set(key, structuredClone(value));
    },
  };
}

async function joinRoom(manager, code, name, clientId) {
  const ws = createFakeSocket();
  const params = new URLSearchParams({ room: code, name, clientId });
  await manager.handleWsConnection(ws, { url: `/ws?${params}` });
  return ws;
}

test("storage: a slow concurrent cold read must not overwrite newer cached state", async () => {
  const releases = [];
  const storage = createStorage({
    store: {
      get: () =>
        new Promise((resolve) => {
          releases.push(() => resolve({ code: "COLD-1", friends: [], version: 1 }));
        }),
      setJSON: async () => {},
    },
  });

  const firstRead = storage.getRoom("COLD-1");
  const secondRead = storage.getRoom("COLD-1");

  releases[0]();
  const room = await firstRead;
  storage.saveRoom({ ...room, version: 2 });

  releases.slice(1).forEach((release) => release());
  await secondRead;

  assert.equal(storage.getCachedRoom("COLD-1").version, 2);
  await storage.flushAll();
});

test("storage: a failed read rejects instead of reporting the room as missing", async () => {
  const storage = createStorage({
    store: {
      get: async () => {
        throw new Error("blobs unavailable");
      },
      setJSON: async () => {},
    },
  });

  await assert.rejects(() => storage.getRoom("DOWN-1"));
});

test("room manager: a failed read never closes the socket with the fatal 4004 code", async () => {
  const storage = createStorage({
    store: {
      get: async () => {
        throw new Error("blobs unavailable");
      },
      setJSON: async () => {},
    },
  });
  const manager = createRoomManager({ storage });
  const ws = createFakeSocket();

  await assert.rejects(() =>
    manager.handleWsConnection(ws, { url: "/ws?room=DOWN-1&clientId=u-1" })
  );
  assert.notEqual(ws.closed?.code, 4004);
});

test("room manager: rooms can still be created while reads are failing", async () => {
  const storage = createStorage({
    store: {
      get: async () => {
        throw new Error("blobs unavailable");
      },
      setJSON: async () => {},
    },
  });
  const manager = createRoomManager({ storage });

  const { room } = await manager.createRoom({ title: "Offline table" });
  assert.ok(room.code);
});

test("UPDATE_NAME: renaming one 'You' leaves another 'You' member's cards alone", async () => {
  const storage = createStorage({ store: createMemoryStore() });
  const manager = createRoomManager({ storage });
  const { room } = await manager.createRoom({ clientId: "u-host" });

  const host = await joinRoom(manager, room.code, "You", "u-host");
  const guest = await joinRoom(manager, room.code, "You", "u-guest");
  host.push("ADD_PITCH", { title: "Host pick", price: 10 });
  guest.push("ADD_PITCH", { title: "Guest pick", price: 20 });
  guest.push("UPDATE_NAME", { name: "Rafi" });

  const { pitches } = host.last("SYNC_STATE").payload.room;
  assert.equal(pitches.find((p) => p.title === "Guest pick").pitchedBy, "Rafi");
  assert.equal(pitches.find((p) => p.title === "Host pick").pitchedBy, "You");
});

test("UPDATE_NAME: cards saved before author ids existed are still renamed by name", async () => {
  const storage = createStorage({ store: createMemoryStore() });
  const manager = createRoomManager({ storage });
  const { room } = await manager.createRoom({ clientId: "u-host", hostName: "Alice" });

  const legacy = structuredClone(storage.getCachedRoom(room.code));
  legacy.pitches.push({
    id: "p-legacy",
    title: "Legacy pick",
    price: 5,
    pitchedBy: "Alice",
    upvotes: [],
  });
  storage.saveRoom(legacy);

  const host = await joinRoom(manager, room.code, "Alice", "u-host");
  host.push("UPDATE_NAME", { name: "Alicia" });

  const { pitches } = host.last("SYNC_STATE").payload.room;
  assert.equal(pitches.find((p) => p.id === "p-legacy").pitchedBy, "Alicia");
});

test("disconnecting never writes to storage, so a replaced server cannot overwrite its successor", async () => {
  const store = createMemoryStore();
  const storage = createStorage({ store });
  const manager = createRoomManager({ storage });
  const { room } = await manager.createRoom({ clientId: "u-host", hostName: "Host" });
  const host = await joinRoom(manager, room.code, "Host", "u-host");
  await storage.flushAll();

  const newerSnapshot = { ...store.persisted.get(room.code), title: "Edited on new server" };
  store.persisted.set(room.code, newerSnapshot);

  host.close(1012, "Server restarting");
  host.push("ADD_PITCH", { title: "Too late", price: 1 });
  await storage.flushAll();

  assert.equal(store.persisted.get(room.code).title, "Edited on new server");
  assert.equal(storage.getCachedRoom(room.code).friends[0].online, false);
});

test("a socket error while the room is still loading does not crash the process", async () => {
  let releaseRead;
  const storage = createStorage({
    store: {
      get: () =>
        new Promise((resolve) => {
          releaseRead = () => resolve(null);
        }),
      setJSON: async () => {},
    },
  });
  const manager = createRoomManager({ storage });
  const ws = createFakeSocket();
  const connecting = manager.handleWsConnection(ws, { url: "/ws?room=SLOW-1" });

  assert.doesNotThrow(() => ws.emit("error", new Error("Invalid WebSocket frame")));
  releaseRead();
  await connecting;
});

test("UPDATE_NAME: renaming after leaving the split does not opt you back in", async () => {
  const storage = createStorage({ store: createMemoryStore() });
  const manager = createRoomManager({ storage });
  const { room } = await manager.createRoom({ clientId: "u-host", hostName: "Host" });
  const guest = await joinRoom(manager, room.code, "Guest", "u-guest");

  guest.push("REMOVE_CONTRIBUTOR");
  guest.push("UPDATE_NAME", { name: "Guest Two" });

  const { friends } = guest.last("SYNC_STATE").payload.room;
  assert.equal(friends.find((f) => f.name === "Guest Two").isIn, false);
});

test("full table: joining the split reports an error instead of crediting someone else", async () => {
  const storage = createStorage({ store: createMemoryStore() });
  const manager = createRoomManager({ storage });
  const { room } = await manager.createRoom({ clientId: "u-host", hostName: "Host" });

  const packed = structuredClone(storage.getCachedRoom(room.code));
  while (packed.friends.length < 60) {
    const n = packed.friends.length;
    packed.friends.push({ id: `m-${n}`, name: `Friend ${n}`, isIn: false, pledge: null });
  }
  storage.saveRoom(packed);

  const late = await joinRoom(manager, room.code, "Late", "u-late");
  const tickerBefore = storage.getCachedRoom(room.code).tickerLog;
  late.push("JOIN_CONTRIBUTOR", { name: "Late", pledge: 25 });
  assert.match(late.last("ERROR")?.payload.message ?? "", /full/i);

  late.push("UPDATE_NAME", { name: "Later" });
  const after = storage.getCachedRoom(room.code);
  assert.equal(after.tickerLog, tickerBefore);
  assert.equal(after.friends.length, 60);
});
