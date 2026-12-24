import { useState } from 'react';
import { ArrowUp, ExternalLink, Stamp, Trophy } from 'lucide-react';
import { STAMPS } from '../../../shared/giftRules.mjs';
import { isSafeHttpUrl } from '../utils/splitMath.js';
import { formatTimeAgo } from '../utils/timeAgo.js';

const STAMP_INK_CLASS = {
  'ALREADY OWNS': 'text-danger border-danger',
  'TOO CLUTTERY': 'text-warning border-warning',
  'OVER BUDGET': 'text-ink border-ink',
};

export default function PitchCard({
  item,
  now,
  selfMemberId,
  onToggleUpvote,
  onToggleLock,
  onToggleStamp,
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const upvotes = Array.isArray(item.upvotes) ? item.upvotes : [];
  const isVotedByYou = Boolean(selfMemberId) && upvotes.includes(selfMemberId);
  const isStamped = Boolean(item.stamp);
  const numericPrice = Number(item.price) || 0;
  const formattedPrice =
    numericPrice % 1 === 0 ? String(numericPrice) : numericPrice.toFixed(2);

  const safeUrl = isSafeHttpUrl(item.url) ? item.url.trim() : null;
  const safeImage = isSafeHttpUrl(item.image) ? item.image.trim() : null;

  return (
    <article
      style={{ transform: `rotate(${item.tilt || '0deg'})` }}
      className={`pitch-card relative border-[1.5px] border-ink p-5 flex flex-col justify-between ${
        item.locked
          ? 'bg-mint paper-shadow-lg ring-2 ring-forest'
          : isStamped
          ? 'bg-paper-dim/85 opacity-80'
          : 'bg-card paper-shadow'
      }`}
    >
      {/* Top Index Card Header */}
      <div>
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-ink/15 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-ink/65">
          <span>{item.tag}</span>
          <span className="truncate">
            BY {item.pitchedBy} • {formatTimeAgo(item.createdAt, now)}
          </span>
        </div>

        {/* Title & Expressive Serif Price */}
        <div className="flex items-start justify-between gap-3">
          <h2
            className={`min-w-0 break-words font-editorial text-2xl sm:text-[26px] leading-[1.12] ${
              isStamped
                ? 'line-through decoration-danger decoration-2 text-ink/70'
                : 'text-ink'
            }`}
          >
            {item.title}
          </h2>

          <div className="text-right shrink-0">
            <span className="font-editorial text-3xl leading-none font-normal text-ink">
              ${formattedPrice}
            </span>
          </div>
        </div>

        {/* Optional Scraped Thumbnail */}
        {safeImage && !imgFailed && (
          <div className="mt-3 overflow-hidden border-[1.5px] border-ink bg-paper">
            <img
              src={safeImage}
              alt=""
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-36 object-cover"
            />
          </div>
        )}

        {/* Editorial Margin Note */}
        {item.note && (
          <p className="mt-3 text-xs sm:text-[13px] text-ink/80 leading-relaxed border-l-2 border-vermilion pl-2.5 italic">
            “{item.note}”
          </p>
        )}

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 mt-3 font-mono-tech text-[11px] font-semibold text-ink underline underline-offset-2 hover:text-vermilion"
          >
            <span>VIEW ITEM LINK</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {/* Physical Rubber-Stamp Overlay when Vetoed */}
      {item.stamp && (
        <div className="pointer-events-none my-3 flex justify-center">
          <div
            className={`${STAMP_INK_CLASS[item.stamp] || 'text-ink border-ink'} -rotate-5 px-3 py-1 border-[2.5px] font-mono-tech text-xs sm:text-sm font-extrabold tracking-[0.18em] uppercase bg-card/90`}
          >
            STAMP: {item.stamp}
          </div>
        </div>
      )}

      {/* Card Footer: Upvote Counter + Lock Winner + Rubber Stamp Toggles */}
      <div className="mt-5 pt-3.5 border-t-[1.5px] border-dashed border-ink/25 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={isVotedByYou}
            onClick={onToggleUpvote}
            className={`font-mono-tech text-xs font-bold px-3 py-1.5 border-[1.5px] border-ink flex items-center gap-1.5 transition-all cursor-pointer ${
              isVotedByYou
                ? 'bg-vermilion text-white paper-shadow-sm'
                : 'bg-paper hover:bg-ink hover:text-white text-ink'
            }`}
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>
              {upvotes.length} {upvotes.length === 1 ? 'VOTE' : 'VOTES'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={Boolean(item.locked)}
            onClick={onToggleLock}
            className={`font-mono-tech text-xs font-bold px-3 py-1.5 border-[1.5px] border-ink flex items-center gap-1.5 transition-all cursor-pointer ${
              item.locked
                ? 'bg-forest text-white paper-shadow-sm'
                : 'bg-card hover:bg-forest hover:text-white text-ink'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>{item.locked ? 'LOCKED WINNER' : 'LOCK WINNER'}</span>
          </button>
        </div>

        {/* Rubber-Stamp Veto Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-tech text-[10px] text-ink/70 mr-0.5 flex items-center gap-1">
            <Stamp className="w-3 h-3" />
            STAMP:
          </span>
          {STAMPS.map((stamp) => {
            const active = item.stamp === stamp;
            return (
              <button
                key={stamp}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleStamp(stamp)}
                className={`font-mono-tech text-[10px] font-bold px-2 py-0.5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-ink text-paper border-ink'
                    : 'bg-transparent hover:bg-ink/10 text-ink/75 border-ink/30'
                }`}
              >
                {stamp}
              </button>
            );
          })}
        </div>
      </div>
    </article>
  );
}
