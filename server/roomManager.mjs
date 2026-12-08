import crypto from "node:crypto";

export const VALID_STAMPS = new Set([
  "ALREADY OWNS",
  "TOO CLUTTERY",
  "OVER BUDGET",
]);

export const VALID_TAGS = [
  "#Consumable",
  "#Experience",
  "#Upgrade",
  "#ZeroClutter",
];

const TILTS = ["-0.6deg", "0.7deg", "-0.4deg", "0.8deg", "-0.5deg", "0.4deg"];

const BADGE_PALETTE = [
  { bg: "#E84A27", text: "#FFFFFF" },
  { bg: "#18181B", text: "#F6F3EB" },
  { bg: "#2F6F4E", text: "#FFFFFF" },
  { bg: "#D97706", text: "#FFFFFF" },
  { bg: "#4338CA", text: "#FFFFFF" },
  { bg: "#9F1239", text: "#FFFFFF" },
];

const KNOWN_INITIALS = {
  you: "YO",
  nadia: "ND",
  rafi: "RF",
  tara: "TR",
  maya: "MY",
  sam: "SM",
  jordan: "JD",
};

export function makeInitials(name) {
  const clean = String(name || "").trim();
  if (!clean) return "FR";
  const lower = clean.toLowerCase();
  if (KNOWN_INITIALS[lower]) return KNOWN_INITIALS[lower];
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  const letters = clean.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  if (letters.length >= 2) return letters.slice(0, 2);
  return (letters + "X").slice(0, 2);
}

function pickBadgeColors(index) {
  return BADGE_PALETTE[Math.abs(index) % BADGE_PALETTE.length];
}

export function getSelectedGift(pitches = []) {
  if (!Array.isArray(pitches) || pitches.length === 0) return null;
  const locked = pitches.find((p) => Boolean(p.locked));
  if (locked) return { ...locked, isFinal: true };

  const clean = pitches
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => !p.stamp)
    .sort((a, b) => {
      const diff = (b.p.upvotes?.length || 0) - (a.p.upvotes?.length || 0);
      if (diff !== 0) return diff;
      const aTime = a.p.createdAt || "";
      const bTime = b.p.createdAt || "";
      if (aTime !== bTime) return aTime < bTime ? -1 : 1;
      return a.idx - b.idx;
    });

  return clean[0] ? { ...clean[0].p, isFinal: false } : null;
}

function isValidCustomPledge(pledge) {
  return (
    pledge !== null &&
    pledge !== undefined &&
    typeof pledge !== "boolean" &&
    String(pledge).trim() !== "" &&
    Number.isFinite(Number(pledge)) &&
    Number(pledge) >= 0
  );
}

const BASE32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

function generateBase32Token(length = 8) {
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += BASE32_ALPHABET[bytes[i] & 31];
  }
  return out;
}

export function hashClientToken(rawToken) {
  return crypto
    .createHash("sha256")
    .update(String(rawToken || ""))
    .digest("hex");
}

function makeMemberId() {
  return `m-${crypto.randomBytes(6).toString("hex")}`;
}

export function sanitizeRoomForPublic(room) {
  if (!room || typeof room !== "object") return room;
  const { _tokenToMember, ...publicRoom } = room;
  return publicRoom;
}

export function computeSplit(giftPrice, friends = []) {
  const giftCents = Math.round(Math.max(0, Number(giftPrice) || 0) * 100);
  const activeFriends = friends.filter((f) => Boolean(f.isIn));

  const customFriends = activeFriends.filter((f) =>
    isValidCustomPledge(f.pledge)
  );
  const equalFriends = activeFriends.filter(
    (f) => !isValidCustomPledge(f.pledge)
  );

  const customTotalCents = customFriends.reduce(
    (sum, f) => sum + Math.round(Number(f.pledge) * 100),
    0
  );
  const remainingCents = Math.max(0, giftCents - customTotalCents);
  const equalCount = equalFriends.length;

  // Largest-remainder cent-exact allocation across equal splitters
  const baseEqualCents =
    equalCount > 0 ? Math.floor(remainingCents / equalCount) : 0;
  const remainderCents =
    equalCount > 0 ? remainingCents - baseEqualCents * equalCount : 0;

  const equalShareById = new Map();
  equalFriends.forEach((f, idx) => {
    equalShareById.set(f.id, baseEqualCents + (idx < remainderCents ? 1 : 0));
  });

  const perFriendAmounts = {};
  let allocatedTotalCents = 0;
  for (const f of friends) {
    if (!f.isIn) {
      perFriendAmounts[f.id] = 0;
    } else if (isValidCustomPledge(f.pledge)) {
      const cents = Math.round(Number(f.pledge) * 100);
      allocatedTotalCents += cents;
      perFriendAmounts[f.id] = Number((cents / 100).toFixed(2));
    } else {
      const cents = equalShareById.get(f.id) ?? 0;
      allocatedTotalCents += cents;
      perFriendAmounts[f.id] = Number((cents / 100).toFixed(2));
    }
  }

  const uncoveredCents = Math.max(0, giftCents - allocatedTotalCents);
  const overfundedCents = Math.max(0, allocatedTotalCents - giftCents);

  return {
    giftTotal: Number((giftCents / 100).toFixed(2)),
    activeCount: activeFriends.length,
    customCount: customFriends.length,
    equalCount,
    customTotal: Number((customTotalCents / 100).toFixed(2)),
    remainingToSplit: Number((remainingCents / 100).toFixed(2)),
    eachEqualOwes: Number((baseEqualCents / 100).toFixed(2)),
    remainderCents,
    uncoveredAmount: Number((uncoveredCents / 100).toFixed(2)),
    overfundedAmount: Number((overfundedCents / 100).toFixed(2)),
    perFriendAmounts,
  };
}

function sanitizeOptionalHttpUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return u.toString();
    }
  } catch {
    // ignore invalid url
  }
  return "";
}

function buildSeedPitches(hostId, hostName) {
  const now = Date.now();
  return [
    {
      id: "p-1",
      title: "Local Ceramic Pour-Over Workshop (2 Seats)",
      price: 95,
      url: "https://tanahclay.example.com/weekend-wheel",
      image: null,
      tag: "#Experience",
      pitchedBy: "Nadia",
      createdAt: new Date(now - 14 * 60_000).toISOString(),
      timeAgo: "14m ago",
      note: "Zero physical clutter. Alex mentioned wanting to make their own morning coffee dripper.",
      upvotes: [hostId, "nadia"],
      stamp: null,
      locked: false,
      tilt: "-0.6deg",
    },
    {
      id: "p-2",
      title: "Kinfolk Table Hardcover + Maldon Sea Salt Trio",
      price: 78,
      url: "https://kinfolk.example.com/table-bundle",
      image: null,
      tag: "#Consumable",
      pitchedBy: hostName,
      createdAt: new Date(now - 22 * 60_000).toISOString(),
      timeAgo: "22m ago",
      note: "Looks great on the kitchen counter and the flaky salt actually gets used up.",
      upvotes: [hostId],
      stamp: null,
      locked: false,
      tilt: "0.7deg",
    },
    {
      id: "p-3",
      title: "Fellow Stagg EKG Matte Black Kettle",
      price: 165,
      url: "https://fellowproducts.example.com/stagg-ekg",
      image: null,
      tag: "#Upgrade",
      pitchedBy: "Nadia",
      createdAt: new Date(now - 31 * 60_000).toISOString(),
      timeAgo: "31m ago",
      note: "Sleek upgrade, though slightly above our $90 target unless everyone chips in.",
      upvotes: ["nadia"],
      stamp: "OVER BUDGET",
      locked: false,
      tilt: "-0.4deg",
    },
    {
      id: "p-4",
      title: "Apple AirTag 4-Pack + Leather Loop",
      price: 99,
      url: "https://apple.example.com/airtag-4pack",
      image: null,
      tag: "#ZeroClutter",
      pitchedBy: "Nadia",
      createdAt: new Date(now - 45 * 60_000).toISOString(),
      timeAgo: "45m ago",
      note: "Useful for keys, camera bag, and luggage.",
      upvotes: [],
      stamp: "ALREADY OWNS",
      locked: false,
      tilt: "0.8deg",
    },
  ];
}

function buildSeedFriends(hostId, hostName) {
  return [
    {
      id: hostId,
      name: hostName,
      code: makeInitials(hostName),
      badgeBg: "#E84A27",
      badgeText: "#FFFFFF",
      isIn: true,
      pledge: null,
      online: false,
      isBot: false,
    },
    {
      id: "nadia",
      name: "Nadia",
      code: "ND",
      badgeBg: "#18181B",
      badgeText: "#F6F3EB",
      isIn: true,
      pledge: null,
      online: false,
      isBot: false,
    },
  ];
}

export function createRoomManager({ storage }) {
  const roomSockets = new Map(); // Map<roomCode, Set<WebSocket>>
  const clientSockets = new Map(); // Map<roomCode, Map<clientId, Set<WebSocket>>>
  const socketMeta = new WeakMap(); // WebSocket -> { roomCode, clientId }
  const botRounds = new Map(); // Map<roomCode, number>
  const roomDemoTimers = new Map(); // Map<roomCode, Set<Timeout>>
  const allDemoTimers = new Set(); // Set<Timeout>

  storage.setPinnedChecker?.((code) => (roomSockets.get(code)?.size || 0) > 0);

  function getClientsOnline(roomCode) {
    return roomSockets.get(roomCode)?.size || 0;
  }

  function buildSyncPayload(room, selfMemberId = undefined) {
    const publicRoom = sanitizeRoomForPublic(room);
    const selected = getSelectedGift(publicRoom.pitches);
    const split = computeSplit(selected ? selected.price : 0, publicRoom.friends);
    const payload = {
      room: publicRoom,
      split,
      clientsOnline: getClientsOnline(publicRoom.code),
    };
    if (selfMemberId) {
      payload.selfMemberId = selfMemberId;
    }
    return payload;
  }

  function resolveMemberId(room, rawClientToken) {
    if (!room._tokenToMember || typeof room._tokenToMember !== "object") {
      room._tokenToMember = {};
    }
    const tokenHash = hashClientToken(rawClientToken);
    if (room._tokenToMember[tokenHash]) {
      return room._tokenToMember[tokenHash];
    }
    const newId = makeMemberId();
    room._tokenToMember[tokenHash] = newId;
    return newId;
  }

  function sendJson(ws, message) {
    if (ws.readyState === 1) {
      ws.send(JSON.stringify(message));
    }
  }

  function broadcastToRoom(roomCode, message) {
    const sockets = roomSockets.get(roomCode);
    if (!sockets || sockets.size === 0) return;
    const raw = JSON.stringify(message);
    for (const sock of sockets) {
      if (sock.readyState === 1) {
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

  function clearRoomDemoTimers(roomCode) {
    const timers = roomDemoTimers.get(roomCode);
    if (!timers) return;
    for (const timer of timers) {
      clearTimeout(timer);
      allDemoTimers.delete(timer);
    }
    timers.clear();
  }

  function clearAllDemoTimers() {
    for (const timer of allDemoTimers) {
      clearTimeout(timer);
    }
    allDemoTimers.clear();
    for (const set of roomDemoTimers.values()) {
      set.clear();
    }
  }

  function scheduleDemoStep(roomCode, delayMs, fn) {
    let roomSet = roomDemoTimers.get(roomCode);
    if (!roomSet) {
      roomSet = new Set();
      roomDemoTimers.set(roomCode, roomSet);
    }
    const timer = setTimeout(async () => {
      allDemoTimers.delete(timer);
      roomSet.delete(timer);
      try {
        await fn();
      } catch (err) {
        console.error(`[roomManager] Demo step failed for ${roomCode}:`, err);
      }
    }, delayMs);
    allDemoTimers.add(timer);
    roomSet.add(timer);
    return timer;
  }

  async function generateUniqueCode(seedDemo = false) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const token = generateBase32Token(8);
      const candidate = seedDemo
        ? `DEMO-${token}`
        : `${token.slice(0, 4)}-${token.slice(4)}`;
      if (!storage.hasCachedRoom(candidate) && !(await storage.getRoom(candidate))) {
        return candidate;
      }
    }
    const fallback = generateBase32Token(10);
    return seedDemo ? `DEMO-${fallback}` : `${fallback.slice(0, 5)}-${fallback.slice(5)}`;
  }

  async function createRoom(input = {}) {
    const seedDemo = Boolean(input.seedDemo);
    const title =
      String(input.title || "").trim().slice(0, 120) ||
      (seedDemo ? "Alex's 28th Birthday" : "Maya's Housewarming");
    const occasion =
      String(input.occasion || "").trim().slice(0, 40) || "Birthday";
    const rawBudget = Number(input.targetBudget);
    const targetBudget =
      Number.isFinite(rawBudget) && rawBudget >= 10
        ? Math.round(rawBudget)
        : 90;
    const hostName =
      String(input.hostName || "").trim().slice(0, 40) || "You";
    const hostSecretToken =
      String(input.clientId || "").trim().slice(0, 128) ||
      `host-${crypto.randomUUID()}`;
    const hostMemberId = makeMemberId();
    const tokenToMember = {
      [hashClientToken(hostSecretToken)]: hostMemberId,
    };

    const code = await generateUniqueCode(seedDemo);

    const now = new Date().toISOString();
    const room = {
      code,
      isDemo: seedDemo,
      title,
      occasion,
      targetBudget,
      createdAt: now,
      updatedAt: now,
      _tokenToMember: tokenToMember,
      pitches: seedDemo ? buildSeedPitches(hostMemberId, hostName) : [],
      friends: seedDemo
        ? buildSeedFriends(hostMemberId, hostName)
        : [
            {
              id: hostMemberId,
              name: hostName,
              code: makeInitials(hostName),
              badgeBg: "#E84A27",
              badgeText: "#FFFFFF",
              isIn: true,
              pledge: null,
              online: false,
              isBot: false,
            },
          ],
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

  function buildCanonicalAlex88() {
    const now = new Date().toISOString();
    const seedHostId = makeMemberId();
    return {
      code: "ALEX-88",
      isDemo: true,
      title: "Alex's 28th Birthday",
      occasion: "Birthday",
      targetBudget: 90,
      createdAt: now,
      updatedAt: now,
      _tokenToMember: {},
      pitches: buildSeedPitches(seedHostId, "You"),
      friends: buildSeedFriends(seedHostId, "You"),
      tickerLog: "Connected to room #ALEX-88 • 2 friends on the table",
    };
  }

  async function getOrSeedRoom(rawCode) {
    const code = String(rawCode || "").trim().toUpperCase();
    if (!code) return { room: null, seededPromise: null };

    const existing = await storage.getRoom(code);
    if (existing) {
      return { room: existing, seededPromise: null };
    }

    if (code === "ALEX-88") {
      const cached = storage.getCachedRoom(code);
      if (cached) {
        return { room: cached, seededPromise: null };
      }
      const alexRoom = buildCanonicalAlex88();
      const seededPromise = storage.saveRoom(alexRoom);
      return { room: storage.getCachedRoom(code) || alexRoom, seededPromise };
    }

    return { room: null, seededPromise: null };
  }

  function upsertFriend(room, { id, name, isIn, pledge, online, isBot, badgeBg, badgeText }) {
    const existing = room.friends.find((f) => f.id === id);
    if (existing) {
      if (name) {
        existing.name = name.slice(0, 40);
        existing.code = makeInitials(existing.name);
      }
      if (typeof isIn === "boolean") existing.isIn = isIn;
      if (pledge !== undefined) existing.pledge = pledge;
      if (typeof online === "boolean") existing.online = online;
      if (typeof isBot === "boolean") existing.isBot = isBot;
      return existing;
    }

    if (room.friends.length >= 60) {
      return room.friends[room.friends.length - 1];
    }

    const colors = pickBadgeColors(room.friends.length);
    const created = {
      id,
      name: String(name || "Friend").trim().slice(0, 40) || "Friend",
      code: makeInitials(name || "Friend"),
      badgeBg: badgeBg || colors.bg,
      badgeText: badgeText || colors.text,
      isIn: typeof isIn === "boolean" ? isIn : true,
      pledge: pledge !== undefined ? pledge : null,
      online: Boolean(online),
      isBot: Boolean(isBot),
    };
    room.friends.push(created);
    return created;
  }

  function upsertPitch(room, pitch) {
    const existingIdx = room.pitches.findIndex((p) => p.id === pitch.id);
    if (existingIdx !== -1) {
      const existing = room.pitches[existingIdx];
      room.pitches[existingIdx] = {
        ...existing,
        ...pitch,
        upvotes: Array.from(
          new Set([...(existing.upvotes || []), ...(pitch.upvotes || [])])
        ),
      };
      return room.pitches[existingIdx];
    }
    room.pitches.unshift(pitch);
    return pitch;
  }

  function triggerDemoBots(roomCode) {
    if (!storage.getCachedRoom(roomCode)) return;

    clearRoomDemoTimers(roomCode);
    const round = botRounds.get(roomCode) || 0;
    botRounds.set(roomCode, round + 1);
    const phase = round % 3;

    const persistAndSync = (latestRoom, includePresence = false) => {
      latestRoom.updatedAt = new Date().toISOString();
      storage.saveRoom(latestRoom);
      const syncedRoom = storage.getCachedRoom(roomCode) || latestRoom;
      if (includePresence) {
        broadcastPresence(syncedRoom);
      }
      broadcastSyncState(syncedRoom);
    };

    if (phase === 0) {
      // Round 1: Maya pitches Espresso Subscription, Sam joins & upvotes, Jordan joins & upvotes
      scheduleDemoStep(roomCode, 150, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "maya",
          name: "Maya",
          badgeBg: "#4338CA",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const pitch = upsertPitch(room, {
          id: "p-bot-maya-1",
          title: "Small-Batch Single Origin Espresso Subscription (3 Mo)",
          price: 84,
          url: "https://fuglen.example.com/roasters-choice",
          image: null,
          tag: "#Consumable",
          pitchedBy: "Maya",
          createdAt: new Date().toISOString(),
          timeAgo: "Just now",
          note: "Arrives fresh every 3 weeks, zero shelf clutter, right under $90.",
          upvotes: ["maya"],
          stamp: null,
          locked: false,
          tilt: "-0.5deg",
        });
        room.tickerLog = `LIVE • Maya pinned "${pitch.title}" ($${pitch.price})`;
        persistAndSync(room, true);
      });

      scheduleDemoStep(roomCode, 600, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "sam",
          name: "Sam",
          badgeBg: "#2F6F4E",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const target =
          getSelectedGift(room.pitches) || room.pitches[0];
        if (target) {
          const actual = room.pitches.find((p) => p.id === target.id);
          if (actual && !actual.upvotes.includes("sam")) {
            actual.upvotes.push("sam");
          }
        }
        room.tickerLog = "LIVE • Sam joined the table & upvoted the leading pick";
        persistAndSync(room, true);
      });

      scheduleDemoStep(roomCode, 1100, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "jordan",
          name: "Jordan",
          badgeBg: "#D97706",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const target =
          getSelectedGift(room.pitches) || room.pitches[0];
        if (target) {
          const actual = room.pitches.find((p) => p.id === target.id);
          if (actual && !actual.upvotes.includes("jordan")) {
            actual.upvotes.push("jordan");
          }
        }
        room.tickerLog = 'LIVE • Jordan toggled "I\'m In" on the Split Receipt';
        persistAndSync(room, true);
      });
    } else if (phase === 1) {
      // Round 2: Sam pitches Olive Oil Set, Jordan sets $35 custom pledge, Maya pitches Ramen Omakase
      scheduleDemoStep(roomCode, 150, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "sam",
          name: "Sam",
          badgeBg: "#2F6F4E",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const pitch = upsertPitch(room, {
          id: "p-bot-sam-1",
          title: "Artisan Olive Oil + Balsamic Tasting Set",
          price: 68,
          url: "https://brightland.example.com/tasting-set",
          image: null,
          tag: "#ZeroClutter",
          pitchedBy: "Sam",
          createdAt: new Date().toISOString(),
          timeAgo: "Just now",
          note: "Consumable pantry upgrade that always gets finished.",
          upvotes: ["sam"],
          stamp: null,
          locked: false,
          tilt: "0.6deg",
        });
        room.tickerLog = `LIVE • Sam pinned "${pitch.title}" ($${pitch.price})`;
        persistAndSync(room, true);
      });

      scheduleDemoStep(roomCode, 600, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "jordan",
          name: "Jordan",
          badgeBg: "#D97706",
          badgeText: "#FFFFFF",
          isIn: true,
          pledge: 35,
          online: true,
          isBot: true,
        });
        room.tickerLog = "LIVE • Jordan pledged a custom $35 toward the gift";
        persistAndSync(room, true);
      });

      scheduleDemoStep(roomCode, 1100, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "maya",
          name: "Maya",
          badgeBg: "#4338CA",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const pitch = upsertPitch(room, {
          id: "p-bot-maya-2",
          title: "Neighborhood Ramen Omakase Gift Voucher",
          price: 92,
          url: "https://ramen.example.com/omakase-voucher",
          image: null,
          tag: "#Experience",
          pitchedBy: "Maya",
          createdAt: new Date().toISOString(),
          timeAgo: "Just now",
          note: "Zero clutter night out — memorable and easy to schedule.",
          upvotes: ["maya", "sam"],
          stamp: null,
          locked: false,
          tilt: "-0.4deg",
        });
        room.tickerLog = `LIVE • Maya pinned "${pitch.title}" ($${pitch.price})`;
        persistAndSync(room, true);
      });
    } else {
      // Round 3: Maya upvotes top card, Jordan resets to equal split, Sam pitches Tea Flight
      scheduleDemoStep(roomCode, 150, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "maya",
          name: "Maya",
          badgeBg: "#4338CA",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const lead = getSelectedGift(room.pitches) || room.pitches[0];
        if (lead) {
          const actual = room.pitches.find((p) => p.id === lead.id);
          if (actual && !actual.upvotes.includes("maya")) {
            actual.upvotes.push("maya");
          }
          room.tickerLog = `LIVE • Maya upvoted "${lead.title}"`;
        } else {
          room.tickerLog = "LIVE • Maya checked the table";
        }
        persistAndSync(room, true);
      });

      scheduleDemoStep(roomCode, 600, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "jordan",
          name: "Jordan",
          badgeBg: "#D97706",
          badgeText: "#FFFFFF",
          isIn: true,
          pledge: null,
          online: true,
          isBot: true,
        });
        room.tickerLog = "LIVE • Jordan switched back to equal split";
        persistAndSync(room, true);
      });

      scheduleDemoStep(roomCode, 1100, () => {
        const room = storage.getCachedRoom(roomCode);
        if (!room) return;
        upsertFriend(room, {
          id: "sam",
          name: "Sam",
          badgeBg: "#2F6F4E",
          badgeText: "#FFFFFF",
          isIn: true,
          online: true,
          isBot: true,
        });
        const pitch = upsertPitch(room, {
          id: "p-bot-sam-2",
          title: "Botanical Tea Flight + Handthrown Cup",
          price: 74,
          url: "https://tea.example.com/botanical-flight",
          image: null,
          tag: "#Consumable",
          pitchedBy: "Sam",
          createdAt: new Date().toISOString(),
          timeAgo: "Just now",
          note: "Relaxing weekend ritual and fits right under the $90 target.",
          upvotes: ["sam", "jordan"],
          stamp: null,
          locked: false,
          tilt: "0.5deg",
        });
        room.tickerLog = `LIVE • Sam pinned "${pitch.title}" ($${pitch.price})`;
        persistAndSync(room, true);
      });
    }
  }

  function handleWsMessage(ws, rawData) {
    const meta = socketMeta.get(ws);
    if (!meta) return;
    const { roomCode, clientId } = meta;
    const room = storage.getCachedRoom(roomCode);
    if (!room) {
      sendJson(ws, { type: "ERROR", payload: { message: "Room not found" } });
      return;
    }

    let msg;
    try {
      msg = JSON.parse(String(rawData));
    } catch {
      sendJson(ws, { type: "ERROR", payload: { message: "Invalid JSON message" } });
      return;
    }

    if (!msg || typeof msg.type !== "string") {
      sendJson(ws, { type: "ERROR", payload: { message: "Missing message type" } });
      return;
    }

    const payload = msg.payload && typeof msg.payload === "object" ? msg.payload : {};
    const senderFriend = room.friends.find((f) => f.id === clientId);
    const senderName = senderFriend?.name || "You";

    switch (msg.type) {
      case "ADD_PITCH": {
        if (room.pitches.length >= 50) {
          sendJson(ws, {
            type: "ERROR",
            payload: { message: "Room pitch limit reached (50 cards max)" },
          });
          return;
        }
        const title = String(payload.title || "").trim().slice(0, 160);
        if (!title) {
          sendJson(ws, { type: "ERROR", payload: { message: "Pitch title is required" } });
          return;
        }
        const rawPrice =
          typeof payload.price === "boolean" ? NaN : Number(payload.price);
        const price =
          Number.isFinite(rawPrice) && rawPrice >= 0 && rawPrice <= 1_000_000
            ? Number(rawPrice.toFixed(2))
            : 0;
        const url = sanitizeOptionalHttpUrl(payload.url);
        const imageUrl = sanitizeOptionalHttpUrl(payload.image);
        const image = imageUrl || null;
        const tag =
          String(payload.tag || "").trim().slice(0, 40) || "#Consumable";
        const note = String(payload.note || "").trim().slice(0, 400);
        const pitchedBy = String(senderName || "You").trim().slice(0, 40) || "You";

        const pitch = {
          id: `p-${crypto.randomUUID().slice(0, 8)}`,
          title,
          price,
          url,
          image,
          tag,
          pitchedBy,
          createdAt: new Date().toISOString(),
          timeAgo: "Just now",
          note,
          upvotes: [clientId],
          stamp: null,
          locked: false,
          tilt: TILTS[room.pitches.length % TILTS.length],
        };

        room.pitches.unshift(pitch);
        room.updatedAt = new Date().toISOString();
        room.tickerLog = `${pitchedBy} pinned "${title}" ($${price})`;
        storage.saveRoom(room);
        broadcastSyncState(room);
        return;
      }

      case "VOTE_GIFT": {
        const pitchId = String(payload.pitchId || "").trim();
        const pitch = room.pitches.find((p) => p.id === pitchId);
        if (!pitch) {
          sendJson(ws, { type: "ERROR", payload: { message: "Pitch not found" } });
          return;
        }
        const voterId = clientId;
        const voterName =
          room.friends.find((f) => f.id === voterId)?.name || senderName;

        const already = pitch.upvotes.includes(voterId);
        if (already) {
          pitch.upvotes = pitch.upvotes.filter((id) => id !== voterId);
        } else {
          pitch.upvotes = Array.from(new Set([...pitch.upvotes, voterId]));
        }

        room.updatedAt = new Date().toISOString();
        room.tickerLog = `${voterName} ${already ? "unvoted" : "upvoted"} "${pitch.title}"`;
        storage.saveRoom(room);
        broadcastSyncState(room);
        return;
      }

      case "UPDATE_NAME": {
        const nextName = String(payload.name || "").trim().slice(0, 40);
        if (!nextName) {
          sendJson(ws, { type: "ERROR", payload: { message: "Display name is required" } });
          return;
        }
        const prevFriend = room.friends.find((f) => f.id === clientId);
        const prevName = prevFriend?.name || null;
        const friend = upsertFriend(room, {
          id: clientId,
          name: nextName,
          online: true,
        });
        if (prevName && prevName !== friend.name) {
          for (const pitch of room.pitches) {
            if (pitch.pitchedBy === prevName) {
              pitch.pitchedBy = friend.name;
            }
          }
        }
        room.updatedAt = new Date().toISOString();
        room.tickerLog =
          prevName && prevName !== friend.name && prevName !== "You"
            ? `${prevName} is now ${friend.name}`
            : `${friend.name} joined the table`;
        storage.saveRoom(room);
        broadcastPresence(room);
        broadcastSyncState(room);
        return;
      }

      case "VETO_GIFT": {
        const pitchId = String(payload.pitchId || "").trim();
        const stamp = String(payload.stamp || "").trim();
        const pitch = room.pitches.find((p) => p.id === pitchId);
        if (!pitch) {
          sendJson(ws, { type: "ERROR", payload: { message: "Pitch not found" } });
          return;
        }
        if (!VALID_STAMPS.has(stamp)) {
          sendJson(ws, { type: "ERROR", payload: { message: "Invalid stamp type" } });
          return;
        }

        const nextStamp = pitch.stamp === stamp ? null : stamp;
        pitch.stamp = nextStamp;
        if (nextStamp !== null) {
          pitch.locked = false;
        }

        room.updatedAt = new Date().toISOString();
        room.tickerLog = nextStamp
          ? `Stamped "${pitch.title}" → ${nextStamp}`
          : `Removed stamp from "${pitch.title}"`;
        storage.saveRoom(room);
        broadcastSyncState(room);
        return;
      }

      case "REMOVE_CONTRIBUTOR": {
        const requestedId = String(payload.friendId || clientId).trim();
        if (requestedId && requestedId !== clientId) {
          sendJson(ws, {
            type: "ERROR",
            payload: { message: "You can only remove yourself from the split" },
          });
          return;
        }
        const idx = room.friends.findIndex((f) => f.id === clientId);
        if (idx === -1) {
          sendJson(ws, { type: "ERROR", payload: { message: "Contributor not found" } });
          return;
        }
        const target = room.friends[idx];
        if (target.isIn) {
          sendJson(ws, {
            type: "ERROR",
            payload: { message: "Toggle OUT before removing yourself from the split" },
          });
          return;
        }
        room.friends.splice(idx, 1);
        room.updatedAt = new Date().toISOString();
        room.tickerLog = `${target.name} left the split`;
        storage.saveRoom(room);
        broadcastPresence(room);
        broadcastSyncState(room);
        return;
      }

      case "JOIN_CONTRIBUTOR": {
        const rawPledge =
          typeof payload.pledge === "boolean" ? NaN : Number(payload.pledge);
        if (!Number.isFinite(rawPledge) || rawPledge <= 0 || rawPledge > 1_000_000) {
          sendJson(ws, {
            type: "ERROR",
            payload: { message: "Enter a pledge amount greater than $0 to join the split" },
          });
          return;
        }
        const cleanPledge = Number(rawPledge.toFixed(2));
        const joinName =
          String(payload.name || senderName || "You").trim().slice(0, 40) || "You";
        const friend = upsertFriend(room, {
          id: clientId,
          name: joinName,
          isIn: true,
          pledge: cleanPledge,
          online: true,
        });
        room.updatedAt = new Date().toISOString();
        room.tickerLog = `${friend.name} joined the split with $${cleanPledge.toFixed(2)}`;
        storage.saveRoom(room);
        broadcastPresence(room);
        broadcastSyncState(room);
        return;
      }

      case "TOGGLE_CHIP_IN": {
        const friendId = String(payload.friendId || "").trim();
        const friend = room.friends.find((f) => f.id === friendId);
        if (!friend) {
          sendJson(ws, { type: "ERROR", payload: { message: "Contributor not found" } });
          return;
        }
        const isDemoRoom = Boolean(room.isDemo);
        if (friend.id !== clientId && !friend.isBot && !isDemoRoom) {
          sendJson(ws, {
            type: "ERROR",
            payload: { message: "You can only edit your own contribution" },
          });
          return;
        }

        const prevIsIn = Boolean(friend.isIn);
        const prevPledge = friend.pledge ?? null;

        if (payload.pledge !== undefined) {
          if (
            payload.pledge === null ||
            (typeof payload.pledge === "string" && payload.pledge.trim() === "")
          ) {
            friend.pledge = null;
          } else if (typeof payload.pledge === "boolean") {
            sendJson(ws, {
              type: "ERROR",
              payload: { message: "Pledge must be a non-negative number" },
            });
            return;
          } else {
            const num = Number(payload.pledge);
            if (!Number.isFinite(num) || num < 0) {
              sendJson(ws, {
                type: "ERROR",
                payload: { message: "Pledge must be a non-negative number" },
              });
              return;
            }
            if (num > 1_000_000) {
              sendJson(ws, {
                type: "ERROR",
                payload: { message: "Pledge exceeds maximum allowed amount" },
              });
              return;
            }
            friend.pledge = Number(num.toFixed(2));
          }

          if (typeof payload.isIn === "boolean") {
            friend.isIn = payload.isIn;
          } else if (friend.pledge !== null) {
            friend.isIn = true;
          }

          if (friend.isIn === prevIsIn && (friend.pledge ?? null) === prevPledge) {
            return;
          }

          room.tickerLog =
            friend.pledge !== null
              ? `${friend.name} pledged $${friend.pledge.toFixed(2)}`
              : `${friend.name} switched to equal split`;
        } else {
          const nextIsIn =
            typeof payload.isIn === "boolean" ? payload.isIn : !friend.isIn;
          if (nextIsIn === prevIsIn) {
            return;
          }
          friend.isIn = nextIsIn;
          room.tickerLog = `${friend.name} is now ${
            friend.isIn ? "IN on the split" : "OUT of the split"
          }`;
        }

        room.updatedAt = new Date().toISOString();
        storage.saveRoom(room);
        broadcastSyncState(room);
        return;
      }

      case "LOCK_WINNER": {
        const pitchId = String(payload.pitchId || "").trim();
        const target = room.pitches.find((p) => p.id === pitchId);
        if (!target) {
          sendJson(ws, { type: "ERROR", payload: { message: "Pitch not found" } });
          return;
        }

        const nextLocked = !target.locked;
        for (const p of room.pitches) {
          if (p.id === target.id) {
            p.locked = nextLocked;
            if (nextLocked) {
              p.stamp = null;
            }
          } else {
            p.locked = false;
          }
        }

        room.updatedAt = new Date().toISOString();
        room.tickerLog = nextLocked
          ? `LOCKED WINNER: "${target.title}" ($${target.price})`
          : `Unlocked "${target.title}"`;
        storage.saveRoom(room);
        broadcastSyncState(room);
        return;
      }

      case "TRIGGER_DEMO_BOTS": {
        if (!room.isDemo) {
          sendJson(ws, {
            type: "ERROR",
            payload: { message: "Demo bots are only available in demo rooms" },
          });
          return;
        }
        triggerDemoBots(roomCode);
        return;
      }

      default:
        sendJson(ws, {
          type: "ERROR",
          payload: { message: `Unknown event type: ${msg.type}` },
        });
    }
  }

  async function handleWsConnection(ws, req) {
    let parsedUrl;
    try {
      parsedUrl = new URL(req.url || "/ws", "http://localhost");
    } catch {
      sendJson(ws, { type: "ERROR", payload: { message: "Invalid connection URL" } });
      ws.close(4004, "Room not found");
      return;
    }

    const roomCode = String(parsedUrl.searchParams.get("room") || "")
      .trim()
      .toUpperCase();
    const rawName = String(parsedUrl.searchParams.get("name") || "")
      .trim()
      .slice(0, 40);
    const rawClientToken =
      String(parsedUrl.searchParams.get("clientId") || "")
        .trim()
        .slice(0, 128) || `guest-${crypto.randomUUID()}`;

    if (!roomCode) {
      sendJson(ws, { type: "ERROR", payload: { message: "Room not found" } });
      ws.close(4004, "Room not found");
      return;
    }

    const { room: fetchedRoom } = await getOrSeedRoom(roomCode);
    if (!fetchedRoom) {
      sendJson(ws, { type: "ERROR", payload: { message: "Room not found" } });
      ws.close(4004, "Room not found");
      return;
    }

    if (ws.readyState !== 1) {
      return;
    }

    // Re-read from cache after await so concurrent connections share the latest snapshot
    const room = storage.getCachedRoom(roomCode) || fetchedRoom;
    // Map secret client token to an opaque public memberId (never leaks credential)
    const clientId = resolveMemberId(room, rawClientToken);

    let rSockets = roomSockets.get(roomCode);
    if (!rSockets) {
      rSockets = new Set();
      roomSockets.set(roomCode, rSockets);
    }
    rSockets.add(ws);

    let cMap = clientSockets.get(roomCode);
    if (!cMap) {
      cMap = new Map();
      clientSockets.set(roomCode, cMap);
    }
    let cSet = cMap.get(clientId);
    if (!cSet) {
      cSet = new Set();
      cMap.set(clientId, cSet);
    }
    cSet.add(ws);

    socketMeta.set(ws, { roomCode, clientId });

    const existingFriend = room.friends.find((f) => f.id === clientId);
    const resolvedName = existingFriend
      ? existingFriend.name
      : rawName || "You";
    upsertFriend(room, {
      id: clientId,
      name: resolvedName,
      isIn: existingFriend ? existingFriend.isIn : false,
      online: true,
    });
    room.updatedAt = new Date().toISOString();
    storage.saveRoom(room);

    const latestAfterConnect = storage.getCachedRoom(roomCode) || room;
    sendJson(ws, {
      type: "SYNC_STATE",
      payload: buildSyncPayload(latestAfterConnect, clientId),
    });
    broadcastPresence(latestAfterConnect);

    ws.on("message", (data) => {
      handleWsMessage(ws, data);
    });

    ws.on("close", () => {
      const socketsInRoom = roomSockets.get(roomCode);
      if (socketsInRoom) {
        socketsInRoom.delete(ws);
        if (socketsInRoom.size === 0) {
          roomSockets.delete(roomCode);
        }
      }

      const latestRoom = storage.getCachedRoom(roomCode);

      const clientsInRoom = clientSockets.get(roomCode);
      if (clientsInRoom) {
        const clientSet = clientsInRoom.get(clientId);
        if (clientSet) {
          clientSet.delete(ws);
          if (clientSet.size === 0) {
            clientsInRoom.delete(clientId);
            if (latestRoom) {
              const friend = latestRoom.friends.find((f) => f.id === clientId);
              if (friend) {
                friend.online = false;
                latestRoom.updatedAt = new Date().toISOString();
                storage.saveRoom(latestRoom);
              }
            }
          }
        }
        if (clientsInRoom.size === 0) {
          clientSockets.delete(roomCode);
        }
      }

      const presenceRoom = storage.getCachedRoom(roomCode) || latestRoom;
      if (presenceRoom) {
        broadcastPresence(presenceRoom);
      }
    });

    ws.on("error", (err) => {
      console.error(`[ws] Socket error in room ${roomCode}:`, err?.message || err);
    });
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
