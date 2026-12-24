import crypto from "node:crypto";
import { STAMPS } from "../shared/giftRules.mjs";
import {
  MAX_AMOUNT,
  MAX_FRIENDS,
  MAX_PITCHES,
  cleanText,
  sanitizeOptionalHttpUrl,
  upsertFriend,
} from "./roomModel.mjs";

const TILTS = ["-0.6deg", "0.7deg", "-0.4deg", "0.8deg", "-0.5deg", "0.4deg"];

const SYNC = { presence: false };
const SYNC_WITH_PRESENCE = { presence: true };
const NO_CHANGE = null;

const fail = (error) => ({ error });
const tableFull = () => fail(`This table is full (${MAX_FRIENDS} people max)`);

function toNumber(value) {
  return typeof value === "boolean" ? NaN : Number(value);
}

function findPitch(room, payload) {
  const pitchId = String(payload.pitchId || "").trim();
  return room.pitches.find((p) => p.id === pitchId);
}

function addPitch({ room, clientId, senderName, payload }) {
  if (room.pitches.length >= MAX_PITCHES) {
    return fail(`Room pitch limit reached (${MAX_PITCHES} cards max)`);
  }
  const title = cleanText(payload.title, 160);
  if (!title) return fail("Pitch title is required");

  const rawPrice = toNumber(payload.price);
  const price =
    Number.isFinite(rawPrice) && rawPrice >= 0 && rawPrice <= MAX_AMOUNT
      ? Number(rawPrice.toFixed(2))
      : 0;

  room.pitches.unshift({
    id: `p-${crypto.randomUUID().slice(0, 8)}`,
    title,
    price,
    url: sanitizeOptionalHttpUrl(payload.url),
    image: sanitizeOptionalHttpUrl(payload.image) || null,
    tag: cleanText(payload.tag, 40, "#Consumable"),
    pitchedBy: senderName,
    pitchedById: clientId,
    createdAt: new Date().toISOString(),
    note: cleanText(payload.note, 400),
    upvotes: [clientId],
    stamp: null,
    locked: false,
    tilt: TILTS[room.pitches.length % TILTS.length],
  });
  room.tickerLog = `${senderName} pinned "${title}" ($${price})`;
  return SYNC;
}

function voteGift({ room, clientId, senderName, payload }) {
  const pitch = findPitch(room, payload);
  if (!pitch) return fail("Pitch not found");

  const already = pitch.upvotes.includes(clientId);
  pitch.upvotes = already
    ? pitch.upvotes.filter((id) => id !== clientId)
    : [...pitch.upvotes, clientId];
  room.tickerLog = `${senderName} ${already ? "unvoted" : "upvoted"} "${pitch.title}"`;
  return SYNC;
}

function updateName({ room, clientId, sender, payload }) {
  const nextName = cleanText(payload.name, 40);
  if (!nextName) return fail("Display name is required");

  const prevName = sender?.name || null;
  const friend = upsertFriend(room, {
    id: clientId,
    name: nextName,
    isIn: sender ? sender.isIn : false,
    online: true,
  });
  if (!friend) return tableFull();

  for (const pitch of room.pitches) {
    // Cards saved before pitchedById existed can only be matched by name
    const isOwn = pitch.pitchedById
      ? pitch.pitchedById === clientId
      : prevName !== null && pitch.pitchedBy === prevName;
    if (isOwn) pitch.pitchedBy = friend.name;
  }

  room.tickerLog =
    prevName && prevName !== friend.name && prevName !== "You"
      ? `${prevName} is now ${friend.name}`
      : `${friend.name} joined the table`;
  return SYNC_WITH_PRESENCE;
}

function vetoGift({ room, payload }) {
  const pitch = findPitch(room, payload);
  if (!pitch) return fail("Pitch not found");
  const stamp = String(payload.stamp || "").trim();
  if (!STAMPS.includes(stamp)) return fail("Invalid stamp type");

  pitch.stamp = pitch.stamp === stamp ? null : stamp;
  if (pitch.stamp) pitch.locked = false;
  room.tickerLog = pitch.stamp
    ? `Stamped "${pitch.title}" → ${pitch.stamp}`
    : `Removed stamp from "${pitch.title}"`;
  return SYNC;
}

function lockWinner({ room, payload }) {
  const target = findPitch(room, payload);
  if (!target) return fail("Pitch not found");

  const nextLocked = !target.locked;
  for (const pitch of room.pitches) {
    pitch.locked = pitch === target && nextLocked;
  }
  if (nextLocked) target.stamp = null;
  room.tickerLog = nextLocked
    ? `LOCKED WINNER: "${target.title}" ($${target.price})`
    : `Unlocked "${target.title}"`;
  return SYNC;
}

function removeContributor({ room, clientId, sender, payload }) {
  const requestedId = String(payload.friendId || clientId).trim();
  if (requestedId && requestedId !== clientId) {
    return fail("You can only remove yourself from the split");
  }
  if (!sender) return fail("Contributor not found");
  if (sender.isIn) {
    return fail("Toggle OUT before removing yourself from the split");
  }
  room.friends = room.friends.filter((f) => f !== sender);
  room.tickerLog = `${sender.name} left the split`;
  return SYNC_WITH_PRESENCE;
}

function joinContributor({ room, clientId, senderName, payload }) {
  const rawPledge = toNumber(payload.pledge);
  if (!Number.isFinite(rawPledge) || rawPledge <= 0 || rawPledge > MAX_AMOUNT) {
    return fail("Enter a pledge amount greater than $0 to join the split");
  }
  const pledge = Number(rawPledge.toFixed(2));
  const friend = upsertFriend(room, {
    id: clientId,
    name: cleanText(payload.name || senderName, 40, "You"),
    isIn: true,
    pledge,
    online: true,
  });
  if (!friend) return tableFull();
  room.tickerLog = `${friend.name} joined the split with $${pledge.toFixed(2)}`;
  return SYNC_WITH_PRESENCE;
}

function parsePledge(raw) {
  if (raw === null || (typeof raw === "string" && raw.trim() === "")) {
    return { pledge: null };
  }
  const amount = toNumber(raw);
  if (!Number.isFinite(amount) || amount < 0) {
    return fail("Pledge must be a non-negative number");
  }
  if (amount > MAX_AMOUNT) return fail("Pledge exceeds maximum allowed amount");
  return { pledge: Number(amount.toFixed(2)) };
}

function toggleChipIn({ room, clientId, payload }) {
  const friendId = String(payload.friendId || "").trim();
  const friend = room.friends.find((f) => f.id === friendId);
  if (!friend) return fail("Contributor not found");
  if (friend.id !== clientId && !friend.isBot && !room.isDemo) {
    return fail("You can only edit your own contribution");
  }

  const prevIsIn = Boolean(friend.isIn);
  const requestedIsIn = typeof payload.isIn === "boolean" ? payload.isIn : null;

  if (payload.pledge === undefined) {
    const nextIsIn = requestedIsIn ?? !prevIsIn;
    if (nextIsIn === prevIsIn) return NO_CHANGE;
    friend.isIn = nextIsIn;
    room.tickerLog = `${friend.name} is now ${
      nextIsIn ? "IN on the split" : "OUT of the split"
    }`;
    return SYNC;
  }

  const { pledge, error } = parsePledge(payload.pledge);
  if (error) return fail(error);

  const nextIsIn = requestedIsIn ?? (pledge !== null || prevIsIn);
  if (nextIsIn === prevIsIn && pledge === (friend.pledge ?? null)) {
    return NO_CHANGE;
  }
  friend.pledge = pledge;
  friend.isIn = nextIsIn;
  room.tickerLog =
    pledge !== null
      ? `${friend.name} pledged $${pledge.toFixed(2)}`
      : `${friend.name} switched to equal split`;
  return SYNC;
}

const HANDLERS = new Map([
  ["ADD_PITCH", addPitch],
  ["VOTE_GIFT", voteGift],
  ["VETO_GIFT", vetoGift],
  ["LOCK_WINNER", lockWinner],
  ["UPDATE_NAME", updateName],
  ["TOGGLE_CHIP_IN", toggleChipIn],
  ["JOIN_CONTRIBUTOR", joinContributor],
  ["REMOVE_CONTRIBUTOR", removeContributor],
]);

/**
 * Applies a client event to the room in place.
 * Returns `{ error }` when rejected, `null` when nothing changed, or
 * `{ presence }` when the room must be saved and broadcast.
 */
export function applyRoomEvent(room, { type, payload, clientId }) {
  const handler = HANDLERS.get(type);
  if (!handler) return fail(`Unknown event type: ${type}`);
  const sender = room.friends.find((f) => f.id === clientId);
  return handler({
    room,
    clientId,
    sender,
    senderName: sender?.name || "You",
    payload,
  });
}
