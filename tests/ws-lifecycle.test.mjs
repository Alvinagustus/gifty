import test, { after } from "node:test";
import assert from "node:assert/strict";
import { WebSocket } from "ws";
import {
  buildRoomWsUrl,
  getReconnectDelay,
} from "../client/src/hooks/useRoomSocket.js";

// Set PORT=0 BEFORE importing netlify/server/index.mjs so it binds an ephemeral port
process.env.PORT = "0";
const { server, storage, wss, shutdownHandler } = await import(
  "../netlify/server/index.mjs"
);

await new Promise((resolve) => {
  if (server.listening) return resolve();
  server.once("listening", resolve);
});

const addr = server.address();
const port = typeof addr === "object" && addr ? addr.port : 0;
assert.ok(port > 0, "Expected ephemeral port > 0");
const baseUrl = `http://127.0.0.1:${port}`;
const wsBase = `ws://127.0.0.1:${port}/ws`;

function createWsClient(url) {
  const ws = new WebSocket(url);
  const queue = [];
  const waiters = [];

  ws.on("message", (data) => {
    const msg = JSON.parse(String(data));
    if (waiters.length > 0) {
      for (let i = 0; i < waiters.length; i++) {
        if (waiters[i].predicate(msg)) {
          const waiter = waiters.splice(i, 1)[0];
          clearTimeout(waiter.timer);
          waiter.resolve(msg);
          return;
        }
      }
    }
    queue.push(msg);
  });

  const closePromise = new Promise((resolve) => {
    ws.once("close", (code, reasonBuf) => {
      resolve({ code, reason: reasonBuf.toString() });
    });
  });

  const openPromise = new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });

  function nextMessage(predicate = () => true, timeoutMs = 4000) {
    const idx = queue.findIndex(predicate);
    if (idx !== -1) {
      return Promise.resolve(queue.splice(idx, 1)[0]);
    }
    return new Promise((resolve, reject) => {
      const waiter = {
        predicate,
        resolve,
        timer: setTimeout(() => {
          const wIdx = waiters.indexOf(waiter);
          if (wIdx !== -1) waiters.splice(wIdx, 1);
          reject(new Error(`Timed out waiting for WS message after ${timeoutMs}ms`));
        }, timeoutMs),
      };
      waiters.push(waiter);
    });
  }

  function send(type, payload = {}) {
    ws.send(JSON.stringify({ type, payload }));
  }

  async function close() {
    if (ws.readyState === WebSocket.CLOSED) return closePromise;
    ws.close();
    return closePromise;
  }

  return { ws, openPromise, closePromise, nextMessage, send, close };
}

after(async () => {
  await shutdownHandler({ drained: Promise.resolve() });
});

// ============================================================================
// 1. useRoomSocket.js pure reconnect & URL helper tests
// ============================================================================
test("useRoomSocket helpers: getReconnectDelay and buildRoomWsUrl", () => {
  assert.equal(getReconnectDelay(1012, 500), 0);
  assert.equal(getReconnectDelay(4004, 500), null);

  let plan = getReconnectDelay(1006, 500);
  assert.deepEqual(plan, { delayMs: 500, nextBackoffMs: 1000 });
  plan = getReconnectDelay(1006, plan.nextBackoffMs);
  assert.deepEqual(plan, { delayMs: 1000, nextBackoffMs: 2000 });
  plan = getReconnectDelay(1006, plan.nextBackoffMs);
  assert.deepEqual(plan, { delayMs: 2000, nextBackoffMs: 4000 });
  plan = getReconnectDelay(1006, plan.nextBackoffMs);
  assert.deepEqual(plan, { delayMs: 4000, nextBackoffMs: 8000 });
  plan = getReconnectDelay(1006, plan.nextBackoffMs);
  assert.deepEqual(plan, { delayMs: 8000, nextBackoffMs: 10000 });
  plan = getReconnectDelay(1006, plan.nextBackoffMs);
  assert.deepEqual(plan, { delayMs: 10000, nextBackoffMs: 10000 });

  const wssUrl = buildRoomWsUrl(
    { protocol: "https:", host: "gifty.netlify.app" },
    { roomCode: "alex-88", userName: "Maya", clientId: "u-maya" }
  );
  assert.equal(
    wssUrl,
    "wss://gifty.netlify.app/ws?room=ALEX-88&name=Maya&clientId=u-maya"
  );

  const wsUrl = buildRoomWsUrl(
    { protocol: "http:", host: "localhost:3000" },
    { roomCode: "DEMO-12", userName: "You", clientId: "u-1" }
  );
  assert.equal(
    wsUrl,
    "ws://localhost:3000/ws?room=DEMO-12&name=You&clientId=u-1"
  );
});

// ============================================================================
// 2. Multi-client WebSocket protocol & live demo bots
// ============================================================================
test("WS multi-client sync: join, pitch, vote, veto, chip-in, lock winner, demo bots", async () => {
  // Unknown room closes with 4004
  const badClient = createWsClient(
    `${wsBase}?room=MISSING-00&name=Ghost&clientId=u-ghost`
  );
  const badErr = await badClient.nextMessage((m) => m.type === "ERROR");
  assert.match(badErr.payload.message, /Room not found/i);
  const badClose = await badClient.closePromise;
  assert.equal(badClose.code, 4004);

  // Create a clean room via HTTP
  const createRes = await fetch(`${baseUrl}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "WS Sync Test Room",
      occasion: "Birthday",
      targetBudget: 100,
      hostName: "Alice",
      clientId: "u-alice",
    }),
  });
  assert.equal(createRes.status, 201);
  const createdRoom = await createRes.json();
  const code = createdRoom.code;

  // Client A & Client B join
  const clientA = createWsClient(
    `${wsBase}?room=${code}&name=Alice&clientId=u-alice`
  );
  await clientA.openPromise;
  const syncA0 = await clientA.nextMessage((m) => m.type === "SYNC_STATE");
  assert.equal(syncA0.payload.room.code, code);
  assert.equal(syncA0.payload.clientsOnline, 1);
  const aliceId = syncA0.payload.selfMemberId;
  assert.ok(aliceId && aliceId !== "u-alice", "Public memberId must be opaque");

  const clientB = createWsClient(
    `${wsBase}?room=${code}&name=Bob&clientId=u-bob`
  );
  await clientB.openPromise;
  const syncB0 = await clientB.nextMessage((m) => m.type === "SYNC_STATE");
  assert.equal(syncB0.payload.clientsOnline, 2);
  const bobId = syncB0.payload.selfMemberId;
  assert.ok(bobId && bobId !== "u-bob", "Public memberId must be opaque");
  const presA = await clientA.nextMessage(
    (m) => m.type === "PRESENCE_UPDATE" && m.payload.clientsOnline >= 2
  );
  const bobPresence = presA.payload.friends.find((f) => f.id === bobId);
  assert.ok(bobPresence && bobPresence.online);
  // Finding #3: new WS spectator starts isIn: false (does not silently dilute split)
  assert.equal(bobPresence.isIn, false);

  // Bob explicitly opts into the split
  clientB.send("TOGGLE_CHIP_IN", { friendId: bobId, isIn: true });
  await Promise.all([
    clientA.nextMessage(
      (m) => m.type === "SYNC_STATE" && m.payload.room.friends.find((f) => f.id === bobId)?.isIn === true
    ),
    clientB.nextMessage(
      (m) => m.type === "SYNC_STATE" && m.payload.room.friends.find((f) => f.id === bobId)?.isIn === true
    ),
  ]);

  // ADD_PITCH broadcasts SYNC_STATE to both clients
  clientA.send("ADD_PITCH", {
    title: "Ceramic Matcha Bowl Set",
    price: 90,
    tag: "#Consumable",
    note: "Handmade stoneware",
  });
  const [pitchSyncA, pitchSyncB] = await Promise.all([
    clientA.nextMessage(
      (m) => m.type === "SYNC_STATE" && m.payload.room.pitches.length === 1
    ),
    clientB.nextMessage(
      (m) => m.type === "SYNC_STATE" && m.payload.room.pitches.length === 1
    ),
  ]);
  const pitchId = pitchSyncA.payload.room.pitches[0].id;
  assert.equal(pitchSyncB.payload.room.pitches[0].title, "Ceramic Matcha Bowl Set");
  assert.equal(pitchSyncB.payload.split.eachEqualOwes, 45);

  // Add second pitch so lock winner & sorting can be tested cleanly
  clientB.send("ADD_PITCH", {
    title: "Omakase Dinner Gift Card",
    price: 120,
    tag: "#Experience",
  });
  const [, pitch2SyncB] = await Promise.all([
    clientA.nextMessage(
      (m) => m.type === "SYNC_STATE" && m.payload.room.pitches.length === 2
    ),
    clientB.nextMessage(
      (m) => m.type === "SYNC_STATE" && m.payload.room.pitches.length === 2
    ),
  ]);
  const pitch2Id = pitch2SyncB.payload.room.pitches[0].id;

  // VOTE_GIFT broadcasts updated upvote count (uses server-authenticated bobId)
  clientB.send("VOTE_GIFT", { pitchId });
  const [voteSyncA, voteSyncB] = await Promise.all([
    clientA.nextMessage(
      (m) =>
        m.type === "SYNC_STATE" &&
        m.payload.room.pitches.find((p) => p.id === pitchId)?.upvotes.includes(bobId)
    ),
    clientB.nextMessage(
      (m) =>
        m.type === "SYNC_STATE" &&
        m.payload.room.pitches.find((p) => p.id === pitchId)?.upvotes.includes(bobId)
    ),
  ]);
  assert.equal(
    voteSyncA.payload.room.pitches.find((p) => p.id === pitchId).upvotes.length,
    2
  );
  assert.equal(
    voteSyncB.payload.room.pitches.find((p) => p.id === pitchId).upvotes.length,
    2
  );

  // VETO_GIFT broadcasts diagonal stamp across clients
  for (const stamp of ["ALREADY OWNS", "TOO CLUTTERY", "OVER BUDGET"]) {
    clientA.send("VETO_GIFT", { pitchId: pitch2Id, stamp });
    const [vetoA, vetoB] = await Promise.all([
      clientA.nextMessage(
        (m) =>
          m.type === "SYNC_STATE" &&
          m.payload.room.pitches.find((p) => p.id === pitch2Id)?.stamp === stamp
      ),
      clientB.nextMessage(
        (m) =>
          m.type === "SYNC_STATE" &&
          m.payload.room.pitches.find((p) => p.id === pitch2Id)?.stamp === stamp
      ),
    ]);
    assert.equal(
      vetoA.payload.room.pitches.find((p) => p.id === pitch2Id).locked,
      false
    );
    assert.equal(
      vetoB.payload.room.pitches.find((p) => p.id === pitch2Id).stamp,
      stamp
    );
  }

  // LOCK_WINNER locks stamped pitch, clears its stamp, and clears other locked pitches
  clientA.send("LOCK_WINNER", { pitchId: pitch2Id });
  const [lockA, lockB] = await Promise.all([
    clientA.nextMessage(
      (m) =>
        m.type === "SYNC_STATE" &&
        m.payload.room.pitches.find((p) => p.id === pitch2Id)?.locked === true
    ),
    clientB.nextMessage(
      (m) =>
        m.type === "SYNC_STATE" &&
        m.payload.room.pitches.find((p) => p.id === pitch2Id)?.locked === true
    ),
  ]);
  assert.equal(
    lockA.payload.room.pitches.find((p) => p.id === pitch2Id).stamp,
    null
  );
  assert.equal(lockB.payload.split.giftTotal, 120);
  assert.equal(lockB.payload.split.eachEqualOwes, 60);

  // TOGGLE_CHIP_IN: custom pledge ($30) and OUT toggle
  clientA.send("TOGGLE_CHIP_IN", { friendId: aliceId, pledge: 30 });
  const [pledgeA, pledgeB] = await Promise.all([
    clientA.nextMessage(
      (m) =>
        m.type === "SYNC_STATE" &&
        m.payload.room.friends.find((f) => f.id === aliceId)?.pledge === 30
    ),
    clientB.nextMessage(
      (m) =>
        m.type === "SYNC_STATE" &&
        m.payload.room.friends.find((f) => f.id === aliceId)?.pledge === 30
    ),
  ]);
  assert.equal(pledgeA.payload.split.customTotal, 30);
  assert.equal(pledgeB.payload.split.eachEqualOwes, 90);

  clientB.send("TOGGLE_CHIP_IN", { friendId: bobId, isIn: false });
  const outSync = await clientA.nextMessage(
    (m) =>
      m.type === "SYNC_STATE" &&
      m.payload.room.friends.find((f) => f.id === bobId)?.isIn === false
  );
  assert.equal(outSync.payload.split.activeCount, 1);
  assert.equal(outSync.payload.split.uncoveredAmount, 90);

  // Reset Bob back IN & Alice back to equal split
  clientB.send("TOGGLE_CHIP_IN", { friendId: bobId, isIn: true });
  await clientB.nextMessage(
    (m) =>
      m.type === "SYNC_STATE" &&
      m.payload.room.friends.find((f) => f.id === bobId)?.isIn === true
  );
  clientA.send("TOGGLE_CHIP_IN", { friendId: aliceId, pledge: null });
  await clientA.nextMessage(
    (m) =>
      m.type === "SYNC_STATE" &&
      m.payload.room.friends.find((f) => f.id === aliceId)?.pledge === null
  );

  // TRIGGER_DEMO_BOTS is rejected on real rooms, and works on seedDemo: true rooms
  clientA.send("TRIGGER_DEMO_BOTS", {});
  const botErr = await clientA.nextMessage((m) => m.type === "ERROR");
  assert.match(botErr.payload.message, /only available in demo rooms/i);

  await clientA.close();
  await clientB.close();

  // Verify TRIGGER_DEMO_BOTS works on an actual demo room (seedDemo: true)
  const demoCreateRes = await fetch(`${baseUrl}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ seedDemo: true, hostName: "Judge", clientId: "u-judge" }),
  });
  const demoRoom = await demoCreateRes.json();
  assert.equal(demoRoom.isDemo, true);

  const demoClient = createWsClient(
    `${wsBase}?room=${demoRoom.code}&name=Judge&clientId=u-judge`
  );
  await demoClient.openPromise;
  await demoClient.nextMessage((m) => m.type === "SYNC_STATE");

  demoClient.send("TRIGGER_DEMO_BOTS", {});
  const botSync1 = await demoClient.nextMessage(
    (m) =>
      m.type === "SYNC_STATE" &&
      m.payload.room.friends.some((f) => f.id === "maya") &&
      m.payload.room.friends.some((f) => f.id === "sam") &&
      m.payload.room.friends.some((f) => f.id === "jordan"),
    5000
  );
  assert.ok(
    botSync1.payload.room.pitches.some((p) => p.id === "p-bot-maya-1"),
    "Maya bot pitch should arrive"
  );

  // Trigger a second time and verify no duplicate friend IDs
  demoClient.send("TRIGGER_DEMO_BOTS", {});
  const botSync2 = await demoClient.nextMessage(
    (m) =>
      m.type === "SYNC_STATE" &&
      m.payload.room.pitches.some((p) => p.id === "p-bot-maya-2"),
    5000
  );
  const friendIds = botSync2.payload.room.friends.map((f) => f.id);
  assert.equal(new Set(friendIds).size, friendIds.length, "Friend IDs must not duplicate");

  await demoClient.close();
});

// ============================================================================
// 3. Multi-socket same-clientId refcounting & state preservation
// ============================================================================
test("WS refcounting: closing 1 of 2 sockets for same clientId keeps online=true; closing both preserves isIn+pledge", async () => {
  const createRes = await fetch(`${baseUrl}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Refcount Room",
      hostName: "Observer",
      clientId: "u-obs",
    }),
  });
  const room = await createRes.json();
  const code = room.code;

  const observer = createWsClient(
    `${wsBase}?room=${code}&name=Observer&clientId=u-obs`
  );
  await observer.openPromise;
  await observer.nextMessage((m) => m.type === "SYNC_STATE");
  await observer.nextMessage(
    (m) => m.type === "PRESENCE_UPDATE" && m.payload.clientsOnline === 1
  );

  const tab1 = createWsClient(
    `${wsBase}?room=${code}&name=MultiTab&clientId=u-ref`
  );
  await tab1.openPromise;
  const tab1Sync = await tab1.nextMessage((m) => m.type === "SYNC_STATE");
  const refMemberId = tab1Sync.payload.selfMemberId;
  await observer.nextMessage(
    (m) => m.type === "PRESENCE_UPDATE" && m.payload.clientsOnline === 2
  );

  const tab2 = createWsClient(
    `${wsBase}?room=${code}&name=MultiTab&clientId=u-ref`
  );
  await tab2.openPromise;
  const tab2Sync = await tab2.nextMessage((m) => m.type === "SYNC_STATE");
  assert.equal(tab2Sync.payload.selfMemberId, refMemberId);
  await observer.nextMessage(
    (m) => m.type === "PRESENCE_UPDATE" && m.payload.clientsOnline === 3
  );

  // Mutate friend state: isIn: false and pledge: 25
  tab1.send("TOGGLE_CHIP_IN", { friendId: refMemberId, pledge: 25, isIn: false });
  await observer.nextMessage(
    (m) =>
      m.type === "SYNC_STATE" &&
      m.payload.room.friends.find((f) => f.id === refMemberId)?.pledge === 25
  );

  // Close tab1 while tab2 stays open -> refMemberId must remain online: true
  await tab1.close();
  const presAfter1 = await observer.nextMessage(
    (m) => m.type === "PRESENCE_UPDATE" && m.payload.clientsOnline === 2
  );
  const refAfter1 = presAfter1.payload.friends.find((f) => f.id === refMemberId);
  assert.equal(refAfter1?.online, true);

  // Close tab2 -> refMemberId becomes online: false, stays in friends, preserves isIn + pledge
  await tab2.close();
  const presAfter2 = await observer.nextMessage(
    (m) => m.type === "PRESENCE_UPDATE" && m.payload.clientsOnline === 1
  );
  const refAfter2 = presAfter2.payload.friends.find((f) => f.id === refMemberId);
  assert.ok(refAfter2, "Friend entry must remain after last socket closes");
  assert.equal(refAfter2.online, false);
  assert.equal(refAfter2.isIn, false);
  assert.equal(refAfter2.pledge, 25);

  await observer.close();
});

// ============================================================================
// 4. onShutdown (shutdownHandler) closes clients with 1012 & flushes storage
// ============================================================================
test("onShutdown closes active WS clients with 1012 Server restarting and flushes storage", async () => {
  const client = createWsClient(
    `${wsBase}?room=ALEX-88&name=ShutdownTester&clientId=u-shutdown`
  );
  await client.openPromise;
  await client.nextMessage((m) => m.type === "SYNC_STATE");

  let flushCalled = false;
  let socketStateAtFirstFlush = null;
  const origFlushAll = storage.flushAll;
  // Note: index.mjs holds its own reference to storage.flushAll via `storage.flushAll()`,
  // so wrapping storage.flushAll intercepts the call cleanly!
  storage.flushAll = async (...args) => {
    if (!flushCalled) {
      socketStateAtFirstFlush = [...wss.clients].map((c) => c.readyState);
    }
    flushCalled = true;
    return origFlushAll.apply(storage, args);
  };

  await shutdownHandler({ drained: Promise.resolve() });

  const closeEvent = await client.closePromise;
  assert.equal(closeEvent.code, 1012);
  assert.equal(closeEvent.reason, "Server restarting");
  assert.equal(flushCalled, true, "storage.flushAll() must run during shutdown");
  assert.deepEqual(
    socketStateAtFirstFlush,
    [WebSocket.OPEN],
    "Rooms must be flushed before clients are told to reconnect"
  );
  assert.equal(server.listening, false, "HTTP server must close cleanly");
});
