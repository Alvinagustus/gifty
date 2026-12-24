import { isSafeHttpUrl } from "../shared/giftRules.mjs";
import { makeInitials, pickBadgeColors } from "./identity.mjs";

export const MAX_FRIENDS = 60;
export const MAX_PITCHES = 50;
export const MAX_AMOUNT = 1_000_000;

/** Trims and truncates untrusted text, falling back when nothing is left. */
export function cleanText(value, maxLength, fallback = "") {
  return String(value || "").trim().slice(0, maxLength) || fallback;
}

export function sanitizeOptionalHttpUrl(raw) {
  const value = String(raw || "").trim();
  return isSafeHttpUrl(value) ? new URL(value).toString() : "";
}

export function sanitizeRoomForPublic(room) {
  if (!room || typeof room !== "object") return room;
  const { _tokenToMember, ...publicRoom } = room;
  return publicRoom;
}

/** Adds or updates a friend. Returns null when the table has no seats left. */
export function upsertFriend(room, { id, name, isIn, pledge, online, isBot, badgeBg, badgeText }) {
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

  if (room.friends.length >= MAX_FRIENDS) return null;

  const colors = pickBadgeColors(room.friends.length);
  const cleanName = cleanText(name, 40, "Friend");
  const created = {
    id,
    name: cleanName,
    code: makeInitials(cleanName),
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

export function upsertPitch(room, pitch) {
  const existingIdx = room.pitches.findIndex((p) => p.id === pitch.id);
  if (existingIdx === -1) {
    room.pitches.unshift(pitch);
    return pitch;
  }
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
