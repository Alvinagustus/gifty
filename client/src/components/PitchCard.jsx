import React, { useState } from 'react';
import { ArrowUp, ExternalLink, Stamp, Trophy } from 'lucide-react';
import { isSafeHttpUrl } from '../utils/splitMath.js';

const STAMP_OPTIONS = [
  { label: 'ALREADY OWNS', ink: '#B91C1C', border: '#B91C1C' },
  { label: 'TOO CLUTTERY', ink: '#B45309', border: '#B45309' },
  { label: 'OVER BUDGET', ink: '#18181B', border: '#18181B' },
];

export default function PitchCard({
  item,
  clientId,
  onToggleUpvote,
  onToggleLock,
  onToggleStamp,
}) {
  const [imgFailed, setImgFailed] = useState(false);

  const upvotes = Array.isArray(item.upvotes) ? item.upvotes : [];
  const isVotedByYou = Boolean(clientId) && upvotes.includes(clientId);
  const isStamped = Boolean(item.stamp);
  const displayTag = item.tag || item.category || '#Consumable';
  const numericPrice = Number(item.price) || 0;
  const formattedPrice =
    numericPrice % 1 === 0 ? String(numericPrice) : numericPrice.toFixed(2);

  const safeUrl = isSafeHttpUrl(item.url) ? item.url.trim() : null;
  const safeImage = isSafeHttpUrl(item.image) ? item.image.trim() : null;

  const stampColor =
    item.stamp === 'ALREADY OWNS'
      ? '#B91C1C'
      : item.stamp === 'TOO CLUTTERY'
      ? '#B45309'
      : '#18181B';

  return (
    <article
      style={{ transform: `rotate(${item.tilt || '0deg'})` }}
      className={`pitch-card relative border-[1.5px] border-[#18181B] p-5 flex flex-col justify-between ${
        item.locked
          ? 'bg-[#F2F7F4] paper-shadow-lg ring-2 ring-[#2F6F4E]'
          : isStamped
          ? 'bg-[#EFECE4]/85 opacity-80'
          : 'bg-[#FFFDF9] paper-shadow'
      }`}
    >
      {/* Top Index Card Header */}
      <div>
        <div className="flex items-center justify-between gap-2 pb-2.5 mb-3 border-b border-[#18181B]/15 font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[#18181B]/65">
          <span>{displayTag}</span>
          <span className="truncate">
            BY {item.pitchedBy} • {item.timeAgo || 'Just now'}
          </span>
        </div>

        {/* Title & Expressive Serif Price */}
        <div className="flex items-start justify-between gap-3">
          <h3
            className={`font-editorial text-2xl sm:text-[26px] leading-[1.12] ${
              isStamped
                ? 'line-through decoration-[#B91C1C] decoration-2 text-[#18181B]/60'
                : 'text-[#18181B]'
            }`}
          >
            {item.title}
          </h3>

          <div className="text-right shrink-0">
            <span className="font-editorial text-3xl leading-none font-normal text-[#18181B]">
              ${formattedPrice}
            </span>
          </div>
        </div>

        {/* Optional Scraped Thumbnail */}
        {safeImage && !imgFailed && (
          <div className="mt-3 overflow-hidden border-[1.5px] border-[#18181B] bg-[#F6F3EB]">
            <img
              src={safeImage}
              alt={item.title}
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-36 object-cover"
            />
          </div>
        )}

        {/* Editorial Margin Note */}
        {item.note && (
          <p className="mt-3 text-xs sm:text-[13px] text-[#18181B]/80 leading-relaxed border-l-2 border-[#E84A27] pl-2.5 italic">
            “{item.note}”
          </p>
        )}

        {safeUrl && (
          <a
            href={safeUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1 mt-3 font-mono-tech text-[11px] font-semibold text-[#18181B] underline underline-offset-2 hover:text-[#E84A27]"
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
            style={{
              transform: 'rotate(-5deg)',
              color: stampColor,
              borderColor: stampColor,
            }}
            className="px-3 py-1 border-[2.5px] font-mono-tech text-xs sm:text-sm font-extrabold tracking-[0.18em] uppercase bg-[#FFFDF9]/90"
          >
            STAMP: {item.stamp}
          </div>
        </div>
      )}

      {/* Card Footer: Upvote Counter + Lock Winner + Rubber Stamp Toggles */}
      <div className="mt-5 pt-3.5 border-t-[1.5px] border-dashed border-[#18181B]/25 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            aria-pressed={isVotedByYou}
            onClick={() => onToggleUpvote(item.id)}
            className={`font-mono-tech text-xs font-bold px-3 py-1.5 border-[1.5px] border-[#18181B] flex items-center gap-1.5 transition-all cursor-pointer ${
              isVotedByYou
                ? 'bg-[#E84A27] text-white paper-shadow-sm'
                : 'bg-[#F6F3EB] hover:bg-[#18181B] hover:text-white text-[#18181B]'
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
            onClick={() => onToggleLock(item.id)}
            className={`font-mono-tech text-xs font-bold px-3 py-1.5 border-[1.5px] border-[#18181B] flex items-center gap-1.5 transition-all cursor-pointer ${
              item.locked
                ? 'bg-[#2F6F4E] text-white paper-shadow-sm'
                : 'bg-[#FFFDF9] hover:bg-[#2F6F4E] hover:text-white text-[#18181B]'
            }`}
          >
            <Trophy className="w-3.5 h-3.5" />
            <span>{item.locked ? 'LOCKED WINNER' : 'LOCK WINNER'}</span>
          </button>
        </div>

        {/* Rubber-Stamp Veto Toggles */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono-tech text-[10px] text-[#18181B]/50 mr-0.5 flex items-center gap-1">
            <Stamp className="w-3 h-3" />
            STAMP:
          </span>
          {STAMP_OPTIONS.map((st) => {
            const active = item.stamp === st.label;
            return (
              <button
                key={st.label}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleStamp(item.id, st.label)}
                className={`font-mono-tech text-[10px] font-bold px-2 py-0.5 border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#18181B] text-[#F6F3EB] border-[#18181B]'
                    : 'bg-transparent hover:bg-[#18181B]/10 text-[#18181B]/75 border-[#18181B]/30'
                }`}
              >
                {st.label}
              </button>
            );
          })}
        </div>
      </div>
    </article>
  );
}
