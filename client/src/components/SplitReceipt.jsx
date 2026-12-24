import { Check, Copy } from 'lucide-react';
import ContributorRow from './ContributorRow.jsx';
import JoinSplitForm from './JoinSplitForm.jsx';
import { formatCurrency, getSplitHeadline } from '../utils/splitMath.js';

function describeSplitBasis(split) {
  if (split.equalCount === 0 && split.customCount > 0) {
    return `${formatCurrency(split.customTotal)} pledged of ${formatCurrency(split.giftTotal)}`;
  }
  if (split.customCount > 0) {
    return `${formatCurrency(split.remainingToSplit)} ÷ ${split.equalCount} equal`;
  }
  return `${formatCurrency(split.giftTotal)} ÷ ${split.equalCount} ${
    split.equalCount === 1 ? 'friend' : 'friends'
  }`;
}

function SplitMathBox({ split, hasGift }) {
  const headline = getSplitHeadline(split);

  return (
    <div className="mt-3 p-3.5 bg-paper border-[1.5px] border-ink space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="font-mono-tech text-[10px] font-bold uppercase text-ink/70">
            {headline.label}
          </div>
          <div className="font-mono-tech text-[11px] text-ink/75 mt-0.5">
            {describeSplitBasis(split)}
          </div>
        </div>
        <div
          data-testid="each-person-owes"
          className={`font-mono-tech text-2xl font-extrabold ${
            headline.status === 'short' ? 'text-warning' : 'text-forest'
          }`}
        >
          {formatCurrency(headline.amount)}
        </div>
      </div>

      {split.customCount > 0 && (
        <div className="font-mono-tech text-[10px] text-ink/70 border-t border-ink/15 pt-1.5">
          Custom pledges: {formatCurrency(split.customTotal)} ({split.customCount})
        </div>
      )}
      {hasGift && split.uncoveredAmount > 0 && (
        <div className="font-mono-tech text-[10px] font-bold text-warning">
          Uncovered balance: {formatCurrency(split.uncoveredAmount)}
        </div>
      )}
      {hasGift && split.overfundedAmount > 0 && (
        <div className="font-mono-tech text-[10px] font-bold text-forest">
          Overfunded by {formatCurrency(split.overfundedAmount)}
        </div>
      )}
    </div>
  );
}

export default function SplitReceipt({
  room,
  selfMemberId,
  userName,
  gift,
  split,
  copied,
  onSend,
  onCopy,
}) {
  const { friends } = room;
  const isSelfInRoster = friends.some((f) => f.id === selfMemberId);

  return (
    <aside
      id="split-receipt"
      aria-label="Split receipt"
      className="lg:col-span-4 lg:sticky lg:top-28 scroll-mt-28 min-w-0"
    >
      <div className="bg-card border-[1.5px] border-ink paper-shadow-lg">
        {/* Receipt Top Header */}
        <div className="p-5 border-b-[1.5px] border-dashed border-ink/40 text-center">
          <div className="font-mono-tech text-[10px] tracking-[0.2em] uppercase text-ink/70">
            *** GIFTY SPLIT RECEIPT ***
          </div>
          <h2 className="font-editorial text-3xl text-ink mt-1 break-words">{room.title}</h2>
          <div className="font-mono-tech text-[11px] text-ink/70 mt-1">
            TABLE #{room.code} • TARGET {formatCurrency(room.targetBudget)}
          </div>
        </div>

        {/* Selected / Locked Gift Line Item */}
        <div className="p-5 border-b-[1.5px] border-dashed border-ink/40 space-y-3">
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase">
            <span className={gift?.isFinal ? 'text-forest' : 'text-vermilion'}>
              {gift?.isFinal ? '● LOCKED WINNING PICK' : '○ LEADING CONTENDER'}
            </span>
            <span>QTY 01</span>
          </div>

          {gift ? (
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-editorial text-2xl leading-tight text-ink min-w-0 break-words">
                {gift.title}
              </p>
              <span className="font-mono-tech text-sm font-bold shrink-0">
                {formatCurrency(gift.price)}
              </span>
            </div>
          ) : (
            <p className="font-mono-tech text-xs text-ink/70">
              No un-stamped pitches available.
            </p>
          )}

          <SplitMathBox split={split} hasGift={Boolean(gift)} />
        </div>

        {/* Interactive "I'm In" & Custom Pledge Contributor Roster */}
        <div className="p-5 border-b-[1.5px] border-dashed border-ink/40">
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase tracking-wider text-ink/70 mb-3">
            <span>
              CONTRIBUTORS ({split.activeCount}/{friends.length})
            </span>
            <span>PLEDGE OR SPLIT</span>
          </div>

          <ul className="space-y-2">
            {friends.map((friend) => {
              const isSelf = friend.id === selfMemberId;
              return (
                <ContributorRow
                  key={friend.id}
                  friend={friend}
                  owed={split.perFriendAmounts[friend.id] ?? 0}
                  isSelf={isSelf}
                  canEdit={isSelf || Boolean(friend.isBot) || Boolean(room.isDemo)}
                  onToggleIn={() =>
                    onSend('TOGGLE_CHIP_IN', { friendId: friend.id, isIn: !friend.isIn })
                  }
                  onChangePledge={(pledge) =>
                    onSend('TOGGLE_CHIP_IN', { friendId: friend.id, pledge })
                  }
                  onRemove={() => onSend('REMOVE_CONTRIBUTOR', { friendId: friend.id })}
                />
              );
            })}
          </ul>

          {selfMemberId && !isSelfInRoster && (
            <JoinSplitForm
              userName={userName}
              onJoin={(pledge) => onSend('JOIN_CONTRIBUTOR', { name: userName, pledge })}
            />
          )}
        </div>

        {/* Receipt Footer & Copy Button */}
        <div className="p-5 space-y-3">
          <button
            type="button"
            onClick={onCopy}
            disabled={!gift}
            className="w-full py-3 px-4 bg-ink hover:bg-forest disabled:opacity-50 text-paper font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-ink paper-shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'COPIED RECEIPT SUMMARY' : 'COPY SPLIT SUMMARY'}</span>
          </button>

          <div className="text-center font-mono-tech text-[10px] text-ink/70 tracking-widest">
            THANK YOU FOR NOT BUYING CLUTTER
          </div>
        </div>
      </div>
    </aside>
  );
}
