import { useMemo, useState } from 'react';
import PitchCard from './PitchCard.jsx';
import PitchForm from './PitchForm.jsx';
import SplitReceipt from './SplitReceipt.jsx';
import { useCopy } from '../hooks/useCopy.js';
import { useNow } from '../hooks/useNow.js';
import { buildReceiptSummary } from '../utils/receiptSummary.js';
import {
  compareByVotesAndCreatedAt,
  computeSplit,
  formatCurrency,
  getSplitHeadline,
  selectActiveGift,
} from '../utils/splitMath.js';

const FILTERS = [
  { id: 'all', label: 'ALL CARDS', matches: () => true },
  { id: 'clean', label: 'IN CONTENTION', matches: (pitch) => !pitch.stamp },
  { id: 'stamped', label: 'VETOED', matches: (pitch) => Boolean(pitch.stamp) },
];

/** Locked winner first, vetoed cards last, the rest by votes. */
function sortPitches(pitches) {
  return pitches
    .map((item, idx) => ({ item, idx }))
    .sort(
      (a, b) =>
        Number(Boolean(b.item.locked)) - Number(Boolean(a.item.locked)) ||
        Number(Boolean(a.item.stamp)) - Number(Boolean(b.item.stamp)) ||
        compareByVotesAndCreatedAt(a.item, b.item, a.idx, b.idx)
    )
    .map(({ item }) => item);
}

function getReceiptPillLabel(gift, split) {
  if (!gift) return 'RECEIPT ↓';
  const { status, amount } = getSplitHeadline(split);
  if (status === 'short') return `RECEIPT • ${formatCurrency(amount)} LEFT ↓`;
  if (status === 'funded') return 'RECEIPT • FUNDED ↓';
  return `RECEIPT • ${formatCurrency(amount)}/EA ↓`;
}

export default function RoomView({
  room,
  selfMemberId,
  userName,
  connected,
  onSend,
  onNotice,
  children,
}) {
  const [filterId, setFilterId] = useState('all');
  const { copied: copiedReceipt, copy: copyReceipt } = useCopy();
  const now = useNow();
  const { pitches, friends } = room;

  const sortedPitches = useMemo(() => sortPitches(pitches), [pitches]);
  const visiblePitches = sortedPitches.filter(
    FILTERS.find((filter) => filter.id === filterId).matches
  );
  const gift = useMemo(() => selectActiveGift(pitches), [pitches]);
  const split = useMemo(() => computeSplit(gift?.price ?? 0, friends), [gift, friends]);

  const handleCopyReceipt = async () => {
    const succeeded = await copyReceipt(buildReceiptSummary({ room, gift, split }));
    onNotice(
      succeeded
        ? 'Split Receipt copied to clipboard for WhatsApp / iMessage'
        : 'Notice: Your browser blocked copying the split summary'
    );
  };

  const scrollToReceipt = () => {
    document
      .getElementById('split-receipt')
      ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-9">
      {children}

      {/* Editorial Room Header Banner */}
      <div className="mb-7 pb-5 border-b-[1.5px] border-ink flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 font-mono-tech text-xs font-bold uppercase tracking-wider text-vermilion mb-1">
            <span>{room.occasion}</span>
            <span aria-hidden="true">•</span>
            <span>TARGET ~${room.targetBudget}</span>
            <span aria-hidden="true">•</span>
            <span>
              {friends.length} {friends.length === 1 ? 'FRIEND' : 'FRIENDS'} IN ROOM
            </span>
          </div>
          <h1 className="font-editorial text-4xl sm:text-5xl md:text-6xl leading-none tracking-tight text-ink break-words">
            {room.title}
          </h1>
        </div>

        {/* Filter Tabs styled like Folder Dividers */}
        <div
          role="group"
          aria-label="Filter gift cards"
          className="flex flex-wrap items-center gap-1.5 font-mono-tech text-xs shrink-0"
        >
          {FILTERS.map((filter) => {
            const active = filter.id === filterId;
            return (
              <button
                key={filter.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilterId(filter.id)}
                className={`px-3 py-1.5 border-[1.5px] border-ink font-semibold transition-all cursor-pointer ${
                  active ? 'bg-ink text-paper' : 'bg-card text-ink hover:bg-ink/10'
                }`}
              >
                {filter.label} ({pitches.filter(filter.matches).length})
              </button>
            );
          })}
        </div>
      </div>

      {/* ASYMMETRIC 2-COLUMN WORKSPACE: 65% Table / 35% Thermal Split Receipt */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* LEFT / MAIN AREA (8 cols ~ 66%): Typewriter Index Slot + Scrapbook Cards */}
        <div className="lg:col-span-8 min-w-0 space-y-7">
          <PitchForm
            onPinPitch={(pitch) => onSend('ADD_PITCH', pitch)}
            disabled={!connected}
          />

          {visiblePitches.length === 0 ? (
            <div className="bg-card border-[1.5px] border-dashed border-ink/45 p-8 text-center space-y-2">
              <p className="font-editorial text-3xl text-ink">
                {pitches.length === 0
                  ? 'The table is clear — pin the first gift card above.'
                  : 'No cards match this folder filter.'}
              </p>
              <p className="font-mono-tech text-xs text-ink/70">
                {pitches.length === 0
                  ? 'Paste a product URL or type a gift idea above, then copy the #ROOM-CODE link to invite friends.'
                  : 'Switch filter tabs to view other cards on the table.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
              {visiblePitches.map((item) => (
                <PitchCard
                  key={item.id}
                  item={item}
                  now={now}
                  selfMemberId={selfMemberId}
                  onToggleUpvote={() => onSend('VOTE_GIFT', { pitchId: item.id })}
                  onToggleLock={() => onSend('LOCK_WINNER', { pitchId: item.id })}
                  onToggleStamp={(stamp) =>
                    onSend('VETO_GIFT', { pitchId: item.id, stamp })
                  }
                />
              ))}
            </div>
          )}
        </div>

        {/* RIGHT AREA (4 cols ~ 34%): STICKY THERMAL SPLIT RECEIPT */}
        <SplitReceipt
          room={room}
          selfMemberId={selfMemberId}
          userName={userName}
          gift={gift}
          split={split}
          copied={copiedReceipt}
          onSend={onSend}
          onCopy={handleCopyReceipt}
        />
      </div>

      {/* Mobile Quick-Jump Pill to Thermal Split Receipt */}
      <button
        type="button"
        onClick={scrollToReceipt}
        className="lg:hidden fixed bottom-4 left-4 z-30 px-3.5 py-2.5 bg-ink text-paper border-[1.5px] border-ink paper-shadow-sm font-mono-tech text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
      >
        <span className="w-2 h-2 rounded-full bg-forest" />
        <span>{getReceiptPillLabel(gift, split)}</span>
      </button>
    </main>
  );
}
