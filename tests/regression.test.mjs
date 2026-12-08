import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { WebSocket } from "ws";
import {
  computeSplit as computeServerSplit,
  getSelectedGift,
} from "../server/roomManager.mjs";
import {
  computeSplit as computeClientSplit,
  selectActiveGift,
} from "../client/src/utils/splitMath.js";
import {
  InvalidUrlError,
  SsrfError,
  isBlockedIp,
  scrapeMetadata,
} from "../server/scraper.mjs";

const PROJECT_ROOT = path.resolve(import.meta.dirname, "..");

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server at ${baseUrl} did not respond within ${timeoutMs}ms`);
}

// ============================================================================
// 1. Reproducible Bug Regressions
// ============================================================================
test("BUG-1 regression: getSelectedGift (server) and selectActiveGift (client) must agree on upvote ties", () => {
  // ADD_PITCH unshifts newer pitches to index 0.
  const pitches = [
    {
      id: "p-newer",
      title: "Newer Gift",
      price: 120,
      createdAt: "2026-12-05T05:00:00.000Z",
      upvotes: ["u1"],
      stamp: null,
      locked: false,
    },
    {
      id: "p-older",
      title: "Older Gift",
      price: 50,
      createdAt: "2026-12-05T04:00:00.000Z",
      upvotes: ["u2"],
      stamp: null,
      locked: false,
    },
  ];

  const serverPick = getSelectedGift(pitches);
  const clientPick = selectActiveGift(pitches);

  assert.equal(serverPick?.id, "p-older");
  assert.equal(
    clientPick?.id,
    serverPick?.id,
    `Client selectActiveGift picked ${clientPick?.id} ($${clientPick?.price}) while server getSelectedGift picked ${serverPick?.id} ($${serverPick?.price})`
  );
});

test("BUG-2 regression: scraper slow-drip body timeout must return fallback: true", async () => {
  const slowStream = new ReadableStream({
    async pull(controller) {
      await new Promise((r) => setTimeout(r, 500));
      controller.enqueue(new TextEncoder().encode("<html><head><title>Slow"));
    },
  });

  const result = await scrapeMetadata("https://public.example.com/slow-drip", {
    timeoutMs: 150,
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: async () =>
      new Response(slowStream, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
  });

  assert.equal(
    result.fallback,
    true,
    `Expected fallback: true after slow-drip stream timeout, got ${JSON.stringify(result)}`
  );
});

test("BUG-3 regression: computeSplit server & client must agree when pledge is empty string", () => {
  const friends = [
    { id: "a", name: "Alice", isIn: true, pledge: "" },
    { id: "b", name: "Bob", isIn: true, pledge: null },
  ];

  const serverResult = computeServerSplit(100, friends);
  const clientResult = computeClientSplit(100, friends);

  assert.deepEqual(serverResult, clientResult);
});

// ============================================================================
// 2. Adversarial SSRF & URL Bypass Regressions
// ============================================================================
test("SSRF regression: blocks decimal, hex, octal, shortened, IPv4-mapped IPv6, trailing-dot localhost, and userinfo URLs", async () => {
  const blockedTargets = [
    ["http://2130706433/", SsrfError],
    ["http://0x7f000001/", SsrfError],
    ["http://0177.0.0.1/", SsrfError],
    ["http://127.1/", SsrfError],
    ["http://0177.1/", SsrfError],
    ["http://[::]/", SsrfError],
    ["http://[::1]/", SsrfError],
    ["http://[::ffff:169.254.169.254]/", SsrfError],
    ["http://[::ffff:7f00:1]/", SsrfError],
    ["http://LOCALHOST./", SsrfError],
    ["http://sub.LOCALHOST./", SsrfError],
    ["http://printer.local./", SsrfError],
    ["http://user:pass@example.com/", InvalidUrlError],
  ];

  for (const [target, ExpectedErr] of blockedTargets) {
    await assert.rejects(
      () =>
        scrapeMetadata(target, {
          lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
          fetchFn: async () => {
            throw new Error(`fetchFn must not be called for ${target}`);
          },
        }),
      (err) => err instanceof ExpectedErr,
      `Expected ${ExpectedErr.name} for ${target}`
    );
  }
});

test("SSRF regression: blocks 301/302/307/308 redirect chains, protocol-relative //127.0.0.1, and >5 redirects", async () => {
  const lookupPublic = async () => [{ address: "93.184.216.34", family: 4 }];

  for (const [status, location] of [
    [301, "http://127.0.0.1/secret"],
    [302, "http://[::1]/secret"],
    [307, "http://169.254.169.254/latest/meta-data"],
    [308, "http://[fc00::1]/internal"],
    [302, "//127.0.0.1/proto-relative"],
    [302, "http://[::ffff:7f00:1]/mapped"],
    [302, "http://LOCALHOST./admin"],
  ]) {
    let fetchCount = 0;
    await assert.rejects(
      () =>
        scrapeMetadata("https://public.example.com/start", {
          lookupFn: lookupPublic,
          fetchFn: async () => {
            fetchCount += 1;
            if (fetchCount === 1) {
              return new Response(null, { status, headers: { location } });
            }
            throw new Error(`Should not fetch redirect target ${location}`);
          },
        }),
      (err) => err instanceof SsrfError
    );
    assert.equal(fetchCount, 1);
  }

  // >5 redirects blocked
  let hopCount = 0;
  await assert.rejects(
    () =>
      scrapeMetadata("https://public.example.com/hop0", {
        lookupFn: lookupPublic,
        fetchFn: async () => {
          hopCount += 1;
          return new Response(null, {
            status: 302,
            headers: { location: `/hop${hopCount}` },
          });
        },
      }),
    (err) => err instanceof SsrfError
  );
  assert.equal(hopCount, 6);
});

// ============================================================================
// 3. Split Math Boundaries & Cold-Start + Live WS Adversarial Checks
// ============================================================================
test("computeSplit boundary: empty friends, NaN/negative price, and overfunded custom pledges never yield NaN or negatives", () => {
  for (const price of [-5, Number.NaN, 0, 1e12]) {
    for (const friends of [
      [],
      [{ id: "a", isIn: true, pledge: 999999 }],
      [
        { id: "a", isIn: true, pledge: 999999 },
        { id: "b", isIn: true, pledge: null },
      ],
    ]) {
      for (const fn of [computeServerSplit, computeClientSplit]) {
        const res = fn(price, friends);
        for (const [k, v] of Object.entries(res)) {
          if (typeof v === "number") {
            assert.equal(Number.isNaN(v), false, `${k} must not be NaN`);
            assert.ok(v >= 0, `${k} must be >= 0`);
          }
        }
      }
    }
  }
});

test("Cold-start (<10s), WS malformed frames, XSS URI stripping, and concurrent demo bot spam", async (t) => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const wsBase = `ws://127.0.0.1:${port}/ws`;

  const t0 = performance.now();
  const child = spawn(process.execPath, ["netlify/server/index.mjs"], {
    cwd: PROJECT_ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  t.after(async () => {
    if (!child.killed) {
      child.kill("SIGTERM");
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          try {
            child.kill("SIGKILL");
          } catch {
            // ignore
          }
          resolve();
        }, 2000);
        child.once("exit", () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
  });

  await waitForHealth(baseUrl);
  const coldStartMs = performance.now() - t0;
  assert.ok(coldStartMs < 10_000, `Cold start took ${coldStartMs}ms (must be <10000ms)`);

  const createRes = await fetch(`${baseUrl}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Adversarial Room",
      hostName: "Alice",
      clientId: "alice-secret-token",
      code: "CUSTOM-99",
    }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  const { code } = created;
  // Finding #5: high-entropy Base32 code, ignoring user-supplied code
  assert.notEqual(code, "CUSTOM-99");
  assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  // Finding #1: public room MUST NOT leak clientId or _tokenToMember
  assert.equal(created._tokenToMember, undefined);
  assert.ok(!created.friends.some((f) => f.id === "alice-secret-token"));
  const alicePublicId = created.friends[0].id;

  const ws = new WebSocket(`${wsBase}?room=${code}&name=Alice&clientId=alice-secret-token`);
  const received = [];
  ws.on("message", (d) => received.push(JSON.parse(String(d))));
  await new Promise((resolve, reject) => {
    ws.once("open", resolve);
    ws.once("error", reject);
  });
  await new Promise((r) => setTimeout(r, 80));
  const initialSync = received.find((m) => m.type === "SYNC_STATE");
  assert.equal(initialSync.payload.selfMemberId, alicePublicId);
  received.length = 0;

  // Finding #1 impersonation attempt: Mallory steals alicePublicId and tries to take over Alice
  const malloryWs = new WebSocket(`${wsBase}?room=${code}&name=Mallory&clientId=${alicePublicId}`);
  const malloryMsgs = [];
  malloryWs.on("message", (d) => malloryMsgs.push(JSON.parse(String(d))));
  await new Promise((resolve, reject) => {
    malloryWs.once("open", resolve);
    malloryWs.once("error", reject);
  });
  await new Promise((r) => setTimeout(r, 80));
  malloryWs.send(
    JSON.stringify({ type: "TOGGLE_CHIP_IN", payload: { friendId: alicePublicId, pledge: 0.01 } })
  );
  await new Promise((r) => setTimeout(r, 80));
  const malloryErrors = malloryMsgs.filter((m) => m.type === "ERROR").map((m) => m.payload.message);
  assert.ok(malloryErrors.includes("You can only edit your own contribution"));
  malloryWs.close();

  // Invalid JSON, unknown type, negative pledge
  ws.send("{not-valid-json");
  ws.send(JSON.stringify({ type: "UNKNOWN_EVENT", payload: {} }));
  ws.send(JSON.stringify({ type: "TOGGLE_CHIP_IN", payload: { friendId: alicePublicId, pledge: -10 } }));
  // javascript: URLs stripped, negative price clamped to 0
  ws.send(
    JSON.stringify({
      type: "ADD_PITCH",
      payload: {
        title: "XSS Probe",
        price: -5,
        url: "javascript:alert(1)",
        image: "javascript:alert(1)",
      },
    })
  );
  // Finding #2: TRIGGER_DEMO_BOTS must be rejected on real (non-demo) rooms
  ws.send(JSON.stringify({ type: "TRIGGER_DEMO_BOTS", payload: {} }));

  await new Promise((r) => setTimeout(r, 250));

  const errors = received.filter((m) => m.type === "ERROR").map((m) => m.payload.message);
  assert.ok(errors.includes("Invalid JSON message"));
  assert.ok(errors.some((e) => e.includes("Unknown event type")));
  assert.ok(errors.includes("Pledge must be a non-negative number"));
  assert.ok(errors.includes("Demo bots are only available in demo rooms"));

  const latestSync = [...received].reverse().find((m) => m.type === "SYNC_STATE");
  assert.ok(latestSync);
  // Verify Alice was NOT renamed to Mallory or edited
  const aliceEntry = latestSync.payload.room.friends.find((f) => f.id === alicePublicId);
  assert.equal(aliceEntry.name, "Alice");
  assert.equal(aliceEntry.pledge, null);
  // Verify bots were NOT injected into real room
  assert.ok(!latestSync.payload.room.friends.some((f) => f.isBot));

  const xssPitch = latestSync.payload.room.pitches.find((p) => p.title === "XSS Probe");
  assert.ok(xssPitch);
  assert.equal(xssPitch.price, 0);
  assert.equal(xssPitch.url, "");
  assert.equal(xssPitch.image, null);

  ws.close();
});
