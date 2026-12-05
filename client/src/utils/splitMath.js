/**
 * Deterministic cent-accurate split calculator & gift selection helper.
 * Mirrors server/roomManager.mjs so client and server never drift.
 */

export function isSafeHttpUrl(value) {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function compareByVotesAndCreatedAt(a, b, aIdx = 0, bIdx = 0) {
  const diff = (b.upvotes?.length || 0) - (a.upvotes?.length || 0);
  if (diff !== 0) return diff;

  const aMs = Date.parse(a.createdAt || '');
  const bMs = Date.parse(b.createdAt || '');
  if (Number.isFinite(aMs) && Number.isFinite(bMs) && aMs !== bMs) {
    return aMs - bMs;
  }

  const aStr = String(a.createdAt || '');
  const bStr = String(b.createdAt || '');
  if (aStr && bStr && aStr !== bStr) {
    return aStr < bStr ? -1 : 1;
  }

  return aIdx - bIdx;
}

export function selectActiveGift(pitches = []) {
  if (!Array.isArray(pitches) || pitches.length === 0) return null;

  const locked = pitches.find((p) => Boolean(p.locked));
  if (locked) {
    return { ...locked, isFinal: true };
  }

  const contenders = pitches
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => !p.stamp)
    .sort((a, b) => compareByVotesAndCreatedAt(a.p, b.p, a.idx, b.idx));

  return contenders[0] ? { ...contenders[0].p, isFinal: false } : null;
}

export function computeSplit(giftPrice, friends = []) {
  const giftCents = Math.round(Math.max(0, Number(giftPrice) || 0) * 100);
  const activeFriends = friends.filter((f) => Boolean(f.isIn));

  const isCustomPledge = (f) => {
    if (f.pledge === null || f.pledge === undefined) return false;
    if (typeof f.pledge === 'boolean') return false;
    if (typeof f.pledge === 'string' && f.pledge.trim() === '') return false;
    if (typeof f.pledge !== 'number' && typeof f.pledge !== 'string') return false;
    const num = Number(f.pledge);
    return Number.isFinite(num) && num >= 0;
  };

  const customFriends = activeFriends.filter(isCustomPledge);
  const equalFriends = activeFriends.filter((f) => !isCustomPledge(f));

  const customTotalCents = customFriends.reduce(
    (sum, f) => sum + Math.round(Number(f.pledge) * 100),
    0
  );
  const remainingCents = Math.max(0, giftCents - customTotalCents);
  const equalCount = equalFriends.length;
  const perEqualPersonCents =
    equalCount > 0 ? Math.round(remainingCents / equalCount) : 0;
  const uncoveredCents = equalCount === 0 ? remainingCents : 0;
  const overfundedCents = Math.max(0, customTotalCents - giftCents);

  const perFriendAmounts = {};
  for (const f of friends) {
    if (!f.isIn) {
      perFriendAmounts[f.id] = 0;
    } else if (isCustomPledge(f)) {
      perFriendAmounts[f.id] = Number(
        (Math.round(Number(f.pledge) * 100) / 100).toFixed(2)
      );
    } else {
      perFriendAmounts[f.id] = Number((perEqualPersonCents / 100).toFixed(2));
    }
  }

  return {
    giftTotal: Number((giftCents / 100).toFixed(2)),
    activeCount: activeFriends.length,
    customCount: customFriends.length,
    equalCount,
    customTotal: Number((customTotalCents / 100).toFixed(2)),
    remainingToSplit: Number((remainingCents / 100).toFixed(2)),
    eachEqualOwes: Number((perEqualPersonCents / 100).toFixed(2)),
    uncoveredAmount: Number((uncoveredCents / 100).toFixed(2)),
    overfundedAmount: Number((overfundedCents / 100).toFixed(2)),
    perFriendAmounts,
  };
}

export function formatCurrency(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '$0.00';
  return `$${num.toFixed(2)}`;
}
