import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import { computeSplit as computeServerSplit } from "../server/roomManager.mjs";
import { computeSplit as computeClientSplit } from "../client/src/utils/splitMath.js";
import {
  InvalidUrlError,
  SsrfError,
  isBlockedIp,
  resolveAndValidateHost,
  scrapeMetadata,
} from "../server/scraper.mjs";
import { createStorage } from "../server/storage.mjs";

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
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // retry until server is ready
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`Server at ${baseUrl} did not become healthy within ${timeoutMs}ms`);
}

// ============================================================================
// 1. computeSplit edge cases (server + client parity)
// ============================================================================
test("computeSplit: equal split allocates exact cents via largest-remainder", () => {
  const friends = [
    { id: "you", name: "You", isIn: true, pledge: null },
    { id: "nadia", name: "Nadia", isIn: true, pledge: null },
    { id: "maya", name: "Maya", isIn: true, pledge: null },
  ];

  for (const fn of [computeServerSplit, computeClientSplit]) {
    const result = fn(95, friends);
    assert.equal(result.giftTotal, 95);
    assert.equal(result.activeCount, 3);
    assert.equal(result.customCount, 0);
    assert.equal(result.equalCount, 3);
    assert.equal(result.customTotal, 0);
    assert.equal(result.remainingToSplit, 95);
    assert.equal(result.eachEqualOwes, 31.66);
    assert.equal(result.remainderCents, 2);
    assert.equal(result.uncoveredAmount, 0);
    assert.equal(result.overfundedAmount, 0);
    assert.deepEqual(result.perFriendAmounts, {
      you: 31.67,
      nadia: 31.67,
      maya: 31.66,
    });
    const sum95 = Object.values(result.perFriendAmounts).reduce((a, b) => a + b, 0);
    assert.equal(Number(sum95.toFixed(2)), 95);

    // $10 / 3 -> [$3.34, $3.33, $3.33] = exact $10.00
    const tenDivThree = fn(10, friends);
    assert.deepEqual(tenDivThree.perFriendAmounts, {
      you: 3.34,
      nadia: 3.33,
      maya: 3.33,
    });
    assert.equal(tenDivThree.uncoveredAmount, 0);
    assert.equal(tenDivThree.overfundedAmount, 0);

    // $100 gift, $10 custom + 7 equal -> exact $100.00 sum with zero drift
    const eightFriends = [
      { id: "c0", name: "C0", isIn: true, pledge: 10 },
      ...Array.from({ length: 7 }, (_, i) => ({
        id: `e${i}`,
        name: `E${i}`,
        isIn: true,
        pledge: null,
      })),
    ];
    const mixed = fn(100, eightFriends);
    const mixedSum = Object.values(mixed.perFriendAmounts).reduce((a, b) => a + b, 0);
    assert.equal(Number(mixedSum.toFixed(2)), 100);
    assert.equal(mixed.uncoveredAmount, 0);
    assert.equal(mixed.overfundedAmount, 0);
  }
});

test("computeSplit: mixed custom pledge + equal split and excludes OUT friends", () => {
  const friends = [
    { id: "alice", name: "Alice", isIn: true, pledge: 40 },
    { id: "bob", name: "Bob", isIn: true, pledge: null },
    { id: "carol", name: "Carol", isIn: true, pledge: null },
    { id: "dave", name: "Dave", isIn: false, pledge: 50 },
  ];

  for (const fn of [computeServerSplit, computeClientSplit]) {
    const result = fn(100, friends);
    assert.equal(result.giftTotal, 100);
    assert.equal(result.activeCount, 3);
    assert.equal(result.customCount, 1);
    assert.equal(result.equalCount, 2);
    assert.equal(result.customTotal, 40);
    assert.equal(result.remainingToSplit, 60);
    assert.equal(result.eachEqualOwes, 30);
    assert.equal(result.uncoveredAmount, 0);
    assert.equal(result.overfundedAmount, 0);
    assert.deepEqual(result.perFriendAmounts, {
      alice: 40,
      bob: 30,
      carol: 30,
      dave: 0,
    });
  }
});

test("computeSplit: custom pledges >= price (overfunded)", () => {
  const friends = [
    { id: "alice", name: "Alice", isIn: true, pledge: 50 },
    { id: "bob", name: "Bob", isIn: true, pledge: 45 },
    { id: "carol", name: "Carol", isIn: true, pledge: null },
  ];

  for (const fn of [computeServerSplit, computeClientSplit]) {
    const result = fn(80, friends);
    assert.equal(result.giftTotal, 80);
    assert.equal(result.customTotal, 95);
    assert.equal(result.remainingToSplit, 0);
    assert.equal(result.eachEqualOwes, 0);
    assert.equal(result.uncoveredAmount, 0);
    assert.equal(result.overfundedAmount, 15);
    assert.deepEqual(result.perFriendAmounts, {
      alice: 50,
      bob: 45,
      carol: 0,
    });
  }
});

test("computeSplit: 0 equal splitters leaves uncoveredAmount when custom < gift", () => {
  const friends = [
    { id: "alice", name: "Alice", isIn: true, pledge: 40 },
    { id: "bob", name: "Bob", isIn: true, pledge: 25 },
  ];

  for (const fn of [computeServerSplit, computeClientSplit]) {
    const result = fn(100, friends);
    assert.equal(result.activeCount, 2);
    assert.equal(result.customCount, 2);
    assert.equal(result.equalCount, 0);
    assert.equal(result.eachEqualOwes, 0);
    assert.equal(result.remainingToSplit, 35);
    assert.equal(result.uncoveredAmount, 35);
    assert.equal(result.overfundedAmount, 0);
  }
});

test("computeSplit: 0 active contributors", () => {
  const friends = [
    { id: "alice", name: "Alice", isIn: false, pledge: 20 },
    { id: "bob", name: "Bob", isIn: false, pledge: null },
  ];

  for (const fn of [computeServerSplit, computeClientSplit]) {
    const result = fn(100, friends);
    assert.equal(result.activeCount, 0);
    assert.equal(result.customCount, 0);
    assert.equal(result.equalCount, 0);
    assert.equal(result.eachEqualOwes, 0);
    assert.equal(result.uncoveredAmount, 100);
    assert.equal(result.overfundedAmount, 0);
    assert.deepEqual(result.perFriendAmounts, { alice: 0, bob: 0 });
  }
});

// ============================================================================
// 2. server/scraper.mjs unit tests (protocols, credentials, SSRF, timeout, cap)
// ============================================================================
test("scraper: rejects non-http(s) protocols and embedded credentials", async () => {
  const badUrls = [
    "ftp://example.com/file.html",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "data:text/html,<h1>hi</h1>",
    "http://user:pass@example.com/item",
    "https://onlyuser@example.com/item",
  ];

  for (const bad of badUrls) {
    await assert.rejects(
      () => scrapeMetadata(bad, { fetchFn: async () => { throw new Error("should not fetch"); } }),
      (err) => err instanceof InvalidUrlError
    );
  }
});

test("scraper: rejects localhost, *.localhost, and *.local pre-DNS", async () => {
  let dnsCalled = false;
  const mockLookup = async () => {
    dnsCalled = true;
    return [{ address: "93.184.216.34", family: 4 }];
  };

  for (const host of ["localhost", "foo.localhost", "printer.local", "LOCALHOST."]) {
    await assert.rejects(
      () => resolveAndValidateHost(host, mockLookup),
      (err) => err instanceof SsrfError
    );
  }
  assert.equal(dnsCalled, false, "DNS lookup must not be called for local hostnames");
});

test("scraper: isBlockedIp blocks all private/loopback/link-local/CGNAT/ULA/mapped ranges and allows public IPs", () => {
  const blocked = [
    "127.0.0.1",
    "127.255.255.254",
    "10.0.0.1",
    "10.255.255.254",
    "172.16.0.1",
    "172.31.255.254",
    "192.168.0.1",
    "192.168.255.254",
    "169.254.169.254",
    "169.254.0.1",
    "0.0.0.0",
    "0.12.34.56",
    "100.64.0.1",
    "100.127.255.254",
    "::1",
    "[::1]",
    "::",
    "fc00::1",
    "fd12::1",
    "fe80::1",
    "[fe80::1%eth0]",
    "febf::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "64:ff9b::127.0.0.1",
    "64:ff9b::10.0.0.1",
  ];

  for (const ip of blocked) {
    assert.equal(isBlockedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  const allowed = [
    "93.184.216.34",
    "8.8.8.8",
    "172.15.255.255",
    "172.32.0.1",
    "192.167.1.1",
    "100.63.255.255",
    "100.128.0.1",
    "2606:2800:220:1:248:1893:25c8:1946",
  ];

  for (const ip of allowed) {
    assert.equal(isBlockedIp(ip), false, `Expected ${ip} to be allowed`);
  }
});

test("scraper: blocks redirect-chain SSRF to 169.254.169.254 and internal DNS 10.0.0.5", async () => {
  // Case A: redirect to literal 169.254.169.254
  const fetchedUrlsA = [];
  await assert.rejects(
    () =>
      scrapeMetadata("https://public.example.com/start", {
        lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchFn: async (url) => {
          fetchedUrlsA.push(url);
          if (fetchedUrlsA.length === 1) {
            return new Response(null, {
              status: 302,
              headers: { location: "http://169.254.169.254/latest/meta-data" },
            });
          }
          throw new Error("Should not fetch blocked redirect target");
        },
      }),
    (err) => err instanceof SsrfError
  );
  assert.equal(fetchedUrlsA.length, 1);

  // Case B: redirect to internal.corp resolving to 10.0.0.5
  const fetchedUrlsB = [];
  await assert.rejects(
    () =>
      scrapeMetadata("https://public.example.com/start", {
        lookupFn: async (hostname) => {
          if (hostname === "public.example.com") {
            return [{ address: "93.184.216.34", family: 4 }];
          }
          if (hostname === "internal.corp") {
            return [{ address: "10.0.0.5", family: 4 }];
          }
          return [];
        },
        fetchFn: async (url) => {
          fetchedUrlsB.push(url);
          if (fetchedUrlsB.length === 1) {
            return new Response(null, {
              status: 302,
              headers: { location: "http://internal.corp/admin" },
            });
          }
          throw new Error("Should not fetch internal redirect target");
        },
      }),
    (err) => err instanceof SsrfError
  );
  assert.equal(fetchedUrlsB.length, 1);
});

test("scraper: returns clean fallback placeholder on timeout", async () => {
  const result = await scrapeMetadata("https://slow.example.com/gift", {
    timeoutMs: 60,
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: (_url, { signal }) =>
      new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => {
          reject(signal.reason || new DOMException("Aborted", "AbortError"));
        });
      }),
  });

  assert.deepEqual(result, {
    title: "slow.example.com item",
    image: null,
    price: null,
    url: "https://slow.example.com/gift",
    fallback: true,
  });
});

test("scraper: enforces 1 MB streaming cap and cancels oversized response", async () => {
  let cancelled = false;
  let chunksDelivered = 0;

  const stream = new ReadableStream({
    pull(controller) {
      chunksDelivered += 1;
      controller.enqueue(new Uint8Array(256 * 1024)); // 256 KB per chunk
      if (chunksDelivered > 10) {
        controller.close();
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  const result = await scrapeMetadata("https://huge.example.com/page", {
    maxBytes: 1024 * 1024,
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: async () =>
      new Response(stream, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
  });

  assert.equal(cancelled, true);
  assert.deepEqual(result, {
    title: "huge.example.com item",
    image: null,
    price: null,
    url: "https://huge.example.com/page",
    fallback: true,
  });
});

test("scraper: extracts OG metadata and JSON-LD price with metadata-only shape", async () => {
  const html = `
    <!doctype html>
    <html>
      <head>
        <meta property="og:title" content="Fellow Stagg EKG Kettle" />
        <meta property="og:image" content="/images/kettle.jpg" />
        <meta property="product:price:amount" content="165.00" />
      </head>
      <body><div>Ignored raw body content</div></body>
    </html>
  `;

  const result = await scrapeMetadata("https://shop.example.com/kettle", {
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: async () =>
      new Response(html, {
        status: 200,
        headers: { "content-type": "text/html; charset=utf-8" },
      }),
  });

  assert.deepEqual(Object.keys(result).sort(), ["fallback", "image", "price", "title", "url"]);
  assert.deepEqual(result, {
    title: "Fellow Stagg EKG Kettle",
    image: "https://shop.example.com/images/kettle.jpg",
    price: 165,
    url: "https://shop.example.com/kettle",
    fallback: false,
  });

  const jsonLdHtml = `
    <!doctype html>
    <html>
      <head>
        <title>Pour-Over Ceramic Set</title>
        <script type="application/ld+json">
          {"@type":"Product","offers":{"@type":"Offer","price":"88.50"}}
        </script>
      </head>
      <body></body>
    </html>
  `;
  const jsonLdResult = await scrapeMetadata("https://craft.example.com/pourover", {
    lookupFn: async () => [{ address: "93.184.216.34", family: 4 }],
    fetchFn: async () =>
      new Response(jsonLdHtml, {
        status: 200,
        headers: { "content-type": "text/html" },
      }),
  });
  assert.equal(jsonLdResult.title, "Pour-Over Ceramic Set");
  assert.equal(jsonLdResult.price, 88.5);
  assert.equal(jsonLdResult.fallback, false);
});

// ============================================================================
// 3. server/storage.mjs serialized per-room writes & flushAll
// ============================================================================
test("storage: serializes rapid concurrent saves per room and flushAll persists latest snapshot", async () => {
  const persisted = new Map();
  let activeWrites = 0;
  let maxConcurrentWritesForRoom = 0;
  const writeLog = [];

  const mockStore = {
    async get(key) {
      return persisted.get(key) ?? null;
    },
    async setJSON(key, value) {
      activeWrites += 1;
      maxConcurrentWritesForRoom = Math.max(maxConcurrentWritesForRoom, activeWrites);
      await new Promise((r) => setTimeout(r, 20));
      persisted.set(key, structuredClone(value));
      writeLog.push(value.version);
      activeWrites -= 1;
    },
  };

  const storage = createStorage({ store: mockStore, context: "test" });

  // Fire 5 rapid saves for the same room
  for (let v = 1; v <= 5; v++) {
    storage.saveRoom({ code: "TEST-10", title: "Test", version: v });
  }

  await storage.flushAll();

  assert.equal(maxConcurrentWritesForRoom, 1, "Writes for a single room must serialize");
  assert.equal(persisted.get("TEST-10")?.version, 5, "Latest snapshot must win");
  assert.equal(writeLog[writeLog.length - 1], 5);

  const loaded = await storage.getRoom("test-10");
  assert.equal(loaded?.version, 5);
});

// ============================================================================
// 4. Live HTTP endpoints against running netlify/server/index.mjs
// ============================================================================
test("HTTP API & SPA routes against live netlify/server/index.mjs process", async (t) => {
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ["netlify/server/index.mjs"], {
    cwd: PROJECT_ROOT,
    env: { ...process.env, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderrBuf = "";
  child.stderr.on("data", (d) => {
    stderrBuf += d.toString();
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

  const health = await waitForHealth(baseUrl);
  assert.equal(health.ok, true);
  assert.equal(health.service, "gifty");

  // POST /api/rooms (clean room)
  const createRes = await fetch(`${baseUrl}/api/rooms`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      title: "Sam's Farewell",
      occasion: "Farewell",
      targetBudget: 120,
      hostName: "Alex",
      clientId: "u-alex-1",
    }),
  });
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.match(created.code, /^[A-Z0-9-]+$/);
  assert.equal(created.title, "Sam's Farewell");
  assert.equal(created.pitches.length, 0);

  // GET /api/rooms/:code
  const getCreatedRes = await fetch(`${baseUrl}/api/rooms/${created.code}`);
  assert.equal(getCreatedRes.status, 200);
  const fetchedRoom = await getCreatedRes.json();
  assert.equal(fetchedRoom.code, created.code);

  // GET /api/rooms/ALEX-88 (auto-seeded canonical room)
  const alexRes = await fetch(`${baseUrl}/api/rooms/ALEX-88`);
  assert.equal(alexRes.status, 200);
  const alexRoom = await alexRes.json();
  assert.equal(alexRoom.code, "ALEX-88");
  assert.ok(alexRoom.pitches.length >= 3);

  // GET /api/rooms/UNKNOWN-99 -> 404 JSON
  const missingRoomRes = await fetch(`${baseUrl}/api/rooms/UNKNOWN-99`);
  assert.equal(missingRoomRes.status, 404);
  const missingRoomBody = await missingRoomRes.json();
  assert.equal(missingRoomBody.error, "Room not found");

  // GET /api/scrape SSRF rejections -> 400 JSON
  for (const unsafeUrl of [
    "http://127.0.0.1:8080/secret",
    "http://169.254.169.254/latest/meta-data",
    "http://localhost/admin",
    "ftp://example.com/file",
  ]) {
    const ssrfRes = await fetch(
      `${baseUrl}/api/scrape?url=${encodeURIComponent(unsafeUrl)}`
    );
    assert.equal(ssrfRes.status, 400, `Expected 400 for ${unsafeUrl}`);
    const errJson = await ssrfRes.json();
    assert.ok(errJson.error);
  }

  // GET /api/scrape against a live local mock? No, public-safe URL returns metadata-only 200
  // Even in offline sandboxes, https://example.com returns 200 metadata-only fallback with exact 5 keys
  const scrapeOkRes = await fetch(
    `${baseUrl}/api/scrape?url=${encodeURIComponent("https://example.com/product")}`
  );
  assert.equal(scrapeOkRes.status, 200);
  const scrapeJson = await scrapeOkRes.json();
  assert.deepEqual(Object.keys(scrapeJson).sort(), [
    "fallback",
    "image",
    "price",
    "title",
    "url",
  ]);
  assert.equal(typeof scrapeJson.title, "string");
  assert.equal(scrapeJson.html, undefined);

  // Unknown /api/* returns JSON 404 (not SPA HTML)
  const api404 = await fetch(`${baseUrl}/api/nonexistent-endpoint`);
  assert.equal(api404.status, 404);
  assert.match(api404.headers.get("content-type") || "", /application\/json/);
  const api404Json = await api404.json();
  assert.equal(api404Json.error, "Not found");

  // SPA fallback HTML on /room/ALEX-88
  const spaRes = await fetch(`${baseUrl}/room/ALEX-88`);
  assert.equal(spaRes.status, 200);
  assert.match(spaRes.headers.get("content-type") || "", /text\/html/);
  const spaHtml = await spaRes.text();
  assert.match(spaHtml, /<div id="root">/);

  assert.equal(stderrBuf.includes("Error:"), false, `Unexpected stderr: ${stderrBuf}`);
});
