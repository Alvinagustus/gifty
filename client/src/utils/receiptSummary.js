import { formatCurrency, isCustomPledge } from './splitMath.js';

/** Builds the plain-text split breakdown shared in chat apps. */
export function buildReceiptSummary({ room, gift, split }) {
  const lines = [
    `GIFTY SPLIT RECEIPT — ${room.title.toUpperCase()}`,
    '----------------------------------------',
    `Gift: ${gift.title} (${gift.isFinal ? 'LOCKED WINNER' : 'LEADING CONTENDER'})`,
    `Total: ${formatCurrency(split.giftTotal)}`,
    `Splitting (${split.activeCount}):`,
  ];

  const activeFriends = room.friends.filter((f) => Boolean(f.isIn));
  if (activeFriends.length === 0) {
    lines.push('- Nobody opted in yet');
  }
  for (const friend of activeFriends) {
    const amount = formatCurrency(split.perFriendAmounts[friend.id] ?? 0);
    const kind = isCustomPledge(friend.pledge) ? 'custom pledge' : 'equal split';
    lines.push(`- ${friend.name}: ${amount} (${kind})`);
  }

  if (split.equalCount > 0) {
    lines.push(`Equal share each: ${formatCurrency(split.eachEqualOwes)}`);
  }
  if (split.uncoveredAmount > 0) {
    lines.push(`Uncovered balance: ${formatCurrency(split.uncoveredAmount)}`);
  }
  if (split.overfundedAmount > 0) {
    lines.push(`Overfunded by: ${formatCurrency(split.overfundedAmount)}`);
  }
  if (gift.url) {
    lines.push(`Link: ${gift.url}`);
  }
  return lines.join('\n');
}
