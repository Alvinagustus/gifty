export {
  compareByVotesAndCreatedAt,
  computeSplit,
  isCustomPledge,
  isSafeHttpUrl,
  selectActiveGift,
} from '../../../shared/giftRules.mjs';

export function formatCurrency(amount) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '$0.00';
  return `$${num.toFixed(2)}`;
}

/** Parses a typed dollar amount, or returns null when it is not valid. */
export function parseAmount(value) {
  const trimmed = String(value ?? '').trim();
  if (trimmed === '') return null;
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount >= 0 ? Number(amount.toFixed(2)) : null;
}

/** Picks the single figure that best sums up where the split stands. */
export function getSplitHeadline(split) {
  const allCustom = split.equalCount === 0 && split.customCount > 0;
  if (!allCustom) {
    return { status: 'equal', label: 'EACH PERSON OWES', amount: split.eachEqualOwes };
  }
  if (split.uncoveredAmount > 0) {
    return { status: 'short', label: 'STILL NEEDED', amount: split.uncoveredAmount };
  }
  return { status: 'funded', label: 'FULLY FUNDED', amount: split.customTotal };
}
