import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { formatCurrency, isCustomPledge, parseAmount } from '../utils/splitMath.js';

const PLEDGE_DEBOUNCE_MS = 250;

export default function ContributorRow({
  friend,
  owed,
  isSelf,
  canEdit,
  onToggleIn,
  onChangePledge,
  onRemove,
}) {
  const [draft, setDraft] = useState(null); // null while the saved pledge is shown
  const [needsPledge, setNeedsPledge] = useState(false);
  const inputRef = useRef(null);
  const debounceRef = useRef(null);

  useEffect(() => () => clearTimeout(debounceRef.current), []);

  const savedPledge = isCustomPledge(friend.pledge) ? String(friend.pledge) : '';
  const inputValue = draft ?? savedPledge;
  const hintId = `pledge-hint-${friend.id}`;

  const commitPledge = (value) => {
    clearTimeout(debounceRef.current);
    const pledge = parseAmount(value);
    if (pledge !== null || value.trim() === '') onChangePledge(pledge);
  };

  const handleChange = (e) => {
    const { value } = e.target;
    setNeedsPledge(false);
    setDraft(value);
    // While OUT, hold the draft locally until the user clicks JOIN
    if (!friend.isIn) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => commitPledge(value), PLEDGE_DEBOUNCE_MS);
  };

  const handleBlur = () => {
    if (!friend.isIn || draft === null) return;
    commitPledge(draft);
    setDraft(null);
  };

  const handleToggle = () => {
    if (friend.isIn) {
      onToggleIn();
      return;
    }
    // Joining requires a pledge so nobody dilutes the split by accident
    const pledge = parseAmount(inputValue);
    if (!pledge) {
      setNeedsPledge(true);
      inputRef.current?.focus();
      return;
    }
    onChangePledge(pledge);
    setDraft(null);
  };

  const handleKeyDown = (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (friend.isIn) commitPledge(e.currentTarget.value);
    else handleToggle();
  };

  return (
    <li data-friend-id={friend.id}>
      <div
        className={`w-full px-3 py-2 border-[1.5px] border-ink flex items-center justify-between gap-2 transition-all ${
          friend.isIn ? 'bg-mint text-ink' : 'bg-paper/60 text-ink/70'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <span
            aria-hidden="true"
            style={{
              backgroundColor: friend.badgeBg || '#18181B',
              color: friend.badgeText || '#F6F3EB',
            }}
            className="relative w-6 h-6 rounded-full border border-ink font-mono-tech text-[10px] font-bold flex items-center justify-center shrink-0"
          >
            {friend.code}
          </span>
          <span className="font-semibold text-sm truncate">{friend.name}</span>
        </div>

        <div className="flex items-center gap-1.5 font-mono-tech text-xs font-bold shrink-0">
          {canEdit && (
            <div className="relative w-16">
              <span
                aria-hidden="true"
                className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] text-ink/70 pointer-events-none"
              >
                $
              </span>
              <input
                ref={inputRef}
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                aria-label={`Custom pledge for ${friend.name}`}
                aria-invalid={needsPledge}
                aria-describedby={needsPledge ? hintId : undefined}
                placeholder={friend.isIn ? 'Eq' : '$?'}
                value={inputValue}
                onBlur={handleBlur}
                onKeyDown={handleKeyDown}
                onChange={handleChange}
                className={`w-full pl-4 pr-1 py-0.5 bg-white border text-[11px] font-mono-tech font-semibold text-ink ${
                  needsPledge
                    ? 'border-vermilion ring-1 ring-vermilion'
                    : 'border-ink/40 focus:border-ink'
                }`}
              />
            </div>
          )}

          {friend.isIn && (
            <span className="text-forest min-w-[52px] text-right">
              {formatCurrency(owed)}
            </span>
          )}

          {canEdit ? (
            <button
              type="button"
              onClick={handleToggle}
              title={
                friend.isIn
                  ? 'Currently in the split — click to opt out'
                  : 'Currently out — enter pledge and click to join'
              }
              className={`px-2 py-0.5 border border-ink text-[10px] cursor-pointer transition-colors ${
                friend.isIn
                  ? 'bg-forest hover:bg-danger text-white'
                  : 'bg-white text-ink hover:bg-forest hover:text-white'
              }`}
            >
              {friend.isIn ? '✓ IN' : 'JOIN'}
            </button>
          ) : (
            <span
              className={`px-2 py-0.5 border border-ink/40 text-[10px] ${
                friend.isIn ? 'bg-forest/15 text-forest' : 'bg-paper text-ink/70'
              }`}
            >
              {friend.isIn ? '✓ IN' : 'OUT'}
            </span>
          )}

          {isSelf && !friend.isIn && (
            <button
              type="button"
              onClick={onRemove}
              title="Remove yourself from split"
              aria-label="Remove yourself from split"
              className="p-0.5 inline-flex items-center justify-center border border-ink/35 hover:border-danger hover:text-danger bg-white text-ink/70 transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {needsPledge && (
        <p
          id={hintId}
          role="alert"
          className="mt-1.5 font-mono-tech text-[10px] font-bold text-danger"
        >
          Enter a pledge amount ($) first, then click JOIN.
        </p>
      )}
    </li>
  );
}
