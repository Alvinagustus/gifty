/**
 * Gift selection and cent-exact split rules.
 * Imported by both the server and the client so the two can never drift.
 */

export const STAMPS = ["ALREADY OWNS", "TOO CLUTTERY", "OVER BUDGET"];

export const DEFAULT_TAGS = [
  "#Consumable",
  "#Experience",
  "#Upgrade",
  "#ZeroClutter",
];

function toDollars(cents) {
  return Number((cents / 100).toFixed(2));
}

export function isSafeHttpUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const { protocol } = new URL(value.trim());
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function isCustomPledge(pledge) {
  if (typeof pledge !== "number" && typeof pledge !== "string") return false;
  if (String(pledge).trim() === "") return false;
  const amount = Number(pledge);
  return Number.isFinite(amount) && amount >= 0;
}

export function compareByVotesAndCreatedAt(a, b, aIdx = 0, bIdx = 0) {
  const voteDiff = (b.upvotes?.length || 0) - (a.upvotes?.length || 0);
  if (voteDiff !== 0) return voteDiff;

  const aMs = Date.parse(a.createdAt || "");
  const bMs = Date.parse(b.createdAt || "");
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return aMs - bMs;
  }

  return aIdx - bIdx;
}

export function selectActiveGift(pitches = []) {
  if (!Array.isArray(pitches) || pitches.length === 0) return null;

  const locked = pitches.find((p) => Boolean(p.locked));
  if (locked) return { ...locked, isFinal: true };

  const [leader] = pitches
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => !p.stamp)
    .sort((a, b) => compareByVotesAndCreatedAt(a.p, b.p, a.idx, b.idx));

  return leader ? { ...leader.p, isFinal: false } : null;
}

export function computeSplit(giftPrice, friends = []) {
  const giftCents = Math.round(Math.max(0, Number(giftPrice) || 0) * 100);
  const activeFriends = friends.filter((f) => Boolean(f.isIn));
  const customFriends = activeFriends.filter((f) => isCustomPledge(f.pledge));
  const equalFriends = activeFriends.filter((f) => !isCustomPledge(f.pledge));

  const centsById = new Map();
  let customTotalCents = 0;
  for (const f of customFriends) {
    const cents = Math.round(Number(f.pledge) * 100);
    centsById.set(f.id, cents);
    customTotalCents += cents;
  }

  // Largest-remainder cent-exact allocation across equal splitters
  const remainingCents = Math.max(0, giftCents - customTotalCents);
  const equalCount = equalFriends.length;
  const baseEqualCents =
    equalCount > 0 ? Math.floor(remainingCents / equalCount) : 0;
  const remainderCents =
    equalCount > 0 ? remainingCents - baseEqualCents * equalCount : 0;
  equalFriends.forEach((f, idx) => {
    centsById.set(f.id, baseEqualCents + (idx < remainderCents ? 1 : 0));
  });

  const perFriendAmounts = {};
  for (const f of friends) {
    perFriendAmounts[f.id] = toDollars(centsById.get(f.id) ?? 0);
  }

  const allocatedCents =
    customTotalCents + (equalCount > 0 ? remainingCents : 0);

  return {
    giftTotal: toDollars(giftCents),
    activeCount: activeFriends.length,
    customCount: customFriends.length,
    equalCount,
    customTotal: toDollars(customTotalCents),
    remainingToSplit: toDollars(remainingCents),
    eachEqualOwes: toDollars(baseEqualCents),
    remainderCents,
    uncoveredAmount: toDollars(Math.max(0, giftCents - allocatedCents)),
    overfundedAmount: toDollars(Math.max(0, allocatedCents - giftCents)),
    perFriendAmounts,
  };
}
