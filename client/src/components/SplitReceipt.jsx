import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { computeSplit, formatCurrency } from '../utils/splitMath.js';

export default function SplitReceipt({
  room,
  selectedGift,
  split: serverSplit,
  copiedReceipt = false,
  onToggleFriendIn,
  onChangePledge,
  onCopySplitSummary,
}) {
  const [focusedFriendId, setFocusedFriendId] = useState(null);
  const [draftValues, setDraftValues] = useState({});

  const friends = room?.friends || [];
  const giftPrice = selectedGift ? Number(selectedGift.price) || 0 : 0;
  const split = serverSplit || computeSplit(giftPrice, friends);

  const activeContributors = friends.filter((f) => Boolean(f.isIn));

  const handlePledgeInputChange = (friend, rawValue) => {
    setDraftValues((prev) => ({ ...prev, [friend.id]: rawValue }));

    const trimmed = rawValue.trim();
    if (trimmed === '') {
      onChangePledge(friend, null);
      return;
    }

    const parsed = Number(trimmed);
    if (Number.isFinite(parsed) && parsed >= 0) {
      onChangePledge(friend, Number(parsed.toFixed(2)));
    }
  };

  const handlePledgeBlur = (friend) => {
    setFocusedFriendId(null);
    setDraftValues((prev) => {
      const next = { ...prev };
      delete next[friend.id];
      return next;
    });
  };

  return (
    <aside id="split-receipt" className="lg:col-span-4 lg:sticky lg:top-28 scroll-mt-28">
      <div className="bg-[#FFFDF9] border-[1.5px] border-[#18181B] paper-shadow-lg">
        {/* Receipt Top Header */}
        <div className="p-5 border-b-[1.5px] border-dashed border-[#18181B]/40 text-center">
          <div className="font-mono-tech text-[10px] tracking-[0.2em] uppercase text-[#18181B]/60">
            *** GIFTY SPLIT RECEIPT ***
          </div>
          <h2 className="font-editorial text-3xl text-[#18181B] mt-1">
            {room?.title}
          </h2>
          <div className="font-mono-tech text-[11px] text-[#18181B]/65 mt-1">
            TABLE #{room?.code} • TARGET {formatCurrency(room?.targetBudget ?? 90)}
          </div>
        </div>

        {/* Selected / Locked Gift Line Item */}
        <div className="p-5 border-b-[1.5px] border-dashed border-[#18181B]/40 space-y-3">
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase">
            <span
              className={
                selectedGift?.isFinal ? 'text-[#2F6F4E]' : 'text-[#E84A27]'
              }
            >
              {selectedGift?.isFinal
                ? '● LOCKED WINNING PICK'
                : '○ LEADING CONTENDER'}
            </span>
            <span>QTY 01</span>
          </div>

          {selectedGift ? (
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-editorial text-2xl leading-tight text-[#18181B]">
                {selectedGift.title}
              </p>
              <span className="font-mono-tech text-sm font-bold shrink-0">
                {formatCurrency(selectedGift.price)}
              </span>
            </div>
          ) : (
            <p className="font-mono-tech text-xs text-[#18181B]/50">
              No un-stamped pitches available.
            </p>
          )}

          {/* Per-Person Split Math Box */}
          <div className="mt-3 p-3.5 bg-[#F6F3EB] border-[1.5px] border-[#18181B] space-y-1.5">
            {(() => {
              const allCustom = split.equalCount === 0 && split.customCount > 0;
              const isShort = allCustom && split.uncoveredAmount > 0;
              const isFunded = allCustom && split.uncoveredAmount === 0;
              const headlineLabel = isShort
                ? 'STILL NEEDED'
                : isFunded
                ? 'FULLY FUNDED'
                : 'EACH PERSON OWES';
              const headlineValue = isShort
                ? split.uncoveredAmount
                : isFunded
                ? split.customTotal
                : split.eachEqualOwes;
              const headlineColor = isShort ? 'text-[#B45309]' : 'text-[#2F6F4E]';

              return (
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="font-mono-tech text-[10px] font-bold uppercase text-[#18181B]/65">
                      {headlineLabel}
                    </div>
                    <div className="font-mono-tech text-[11px] text-[#18181B]/75 mt-0.5">
                      {allCustom ? (
                        <>
                          {formatCurrency(split.customTotal)} pledged of{' '}
                          {formatCurrency(split.giftTotal)}
                        </>
                      ) : split.customCount > 0 ? (
                        <>
                          {formatCurrency(split.remainingToSplit)} ÷ {split.equalCount}{' '}
                          equal
                        </>
                      ) : (
                        <>
                          {formatCurrency(split.giftTotal)} ÷ {split.equalCount}{' '}
                          {split.equalCount === 1 ? 'friend' : 'friends'}
                        </>
                      )}
                    </div>
                  </div>
                  <div
                    data-testid="each-person-owes"
                    className={`font-mono-tech text-2xl font-extrabold ${headlineColor}`}
                  >
                    {formatCurrency(headlineValue)}
                  </div>
                </div>
              );
            })()}

            {split.customCount > 0 && (
              <div className="font-mono-tech text-[10px] text-[#18181B]/70 border-t border-[#18181B]/15 pt-1.5">
                Custom pledges: {formatCurrency(split.customTotal)} ({split.customCount})
              </div>
            )}

            {split.uncoveredAmount > 0 && selectedGift && (
              <div className="font-mono-tech text-[10px] font-bold text-[#B45309]">
                Uncovered balance: {formatCurrency(split.uncoveredAmount)}
              </div>
            )}

            {split.overfundedAmount > 0 && selectedGift && (
              <div className="font-mono-tech text-[10px] font-bold text-[#2F6F4E]">
                Overfunded by {formatCurrency(split.overfundedAmount)}
              </div>
            )}
          </div>
        </div>

        {/* Interactive "I'm In" & Custom Pledge Contributor Roster */}
        <div className="p-5 border-b-[1.5px] border-dashed border-[#18181B]/40">
          <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[#18181B]/70 mb-3">
            <span>
              CONTRIBUTORS ({activeContributors.length}/{friends.length})
            </span>
            <span>PLEDGE OR SPLIT</span>
          </div>

          <div className="space-y-2">
            {friends.map((friend) => {
              const owed = split.perFriendAmounts?.[friend.id] ?? 0;
              const serverPledgeStr =
                friend.pledge !== null &&
                friend.pledge !== undefined &&
                Number.isFinite(Number(friend.pledge))
                  ? String(friend.pledge)
                  : '';
              const inputValue =
                focusedFriendId === friend.id && draftValues[friend.id] !== undefined
                  ? draftValues[friend.id]
                  : serverPledgeStr;

              return (
                <div
                  key={friend.id}
                  data-friend-id={friend.id}
                  className={`w-full px-3 py-2 border-[1.5px] border-[#18181B] flex items-center justify-between gap-2 transition-all ${
                    friend.isIn
                      ? 'bg-[#F2F7F4] text-[#18181B]'
                      : 'bg-[#F6F3EB]/60 text-[#18181B]/55'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      style={{
                        backgroundColor: friend.badgeBg || '#18181B',
                        color: friend.badgeText || '#F6F3EB',
                      }}
                      className="relative w-6 h-6 rounded-full border border-[#18181B] font-mono-tech text-[10px] font-bold flex items-center justify-center shrink-0"
                    >
                      {friend.code}
                    </span>
                    <span className="font-semibold text-sm truncate">
                      {friend.name}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 font-mono-tech text-xs font-bold shrink-0">
                    <div className="relative w-16">
                      <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] text-[#18181B]/55 pointer-events-none">
                        $
                      </span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        aria-label={`Custom pledge for ${friend.name}`}
                        placeholder="Eq"
                        value={inputValue}
                        onFocus={() => setFocusedFriendId(friend.id)}
                        onBlur={() => handlePledgeBlur(friend)}
                        onChange={(e) =>
                          handlePledgeInputChange(friend, e.target.value)
                        }
                        className="w-full pl-4 pr-1 py-0.5 bg-white border border-[#18181B]/40 focus:border-[#18181B] text-[11px] font-mono-tech font-semibold text-[#18181B] focus:outline-none"
                      />
                    </div>

                    {friend.isIn && (
                      <span className="text-[#2F6F4E] min-w-[52px] text-right">
                        {formatCurrency(owed)}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onToggleFriendIn(friend)}
                      className={`px-2 py-0.5 border border-[#18181B] text-[10px] cursor-pointer transition-colors ${
                        friend.isIn
                          ? 'bg-[#2F6F4E] text-white'
                          : 'bg-white text-[#18181B]/70 hover:bg-[#18181B] hover:text-white'
                      }`}
                    >
                      {friend.isIn ? "I'M IN" : 'OUT'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Receipt Footer & Copy Button */}
        <div className="p-5 space-y-3">
          <button
            type="button"
            onClick={onCopySplitSummary}
            disabled={!selectedGift}
            className="w-full py-3 px-4 bg-[#18181B] hover:bg-[#2F6F4E] disabled:opacity-50 text-[#F6F3EB] font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-[#18181B] paper-shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            {copiedReceipt ? (
              <>
                <Check className="w-4 h-4" />
                <span>COPIED RECEIPT SUMMARY</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" />
                <span>COPY SPLIT SUMMARY</span>
              </>
            )}
          </button>

          <div className="text-center font-mono-tech text-[10px] text-[#18181B]/50 tracking-widest">
            THANK YOU FOR NOT BUYING CLUTTER
          </div>
        </div>
      </div>
    </aside>
  );
}
