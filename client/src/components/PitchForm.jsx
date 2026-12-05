import React, { useState } from 'react';
import { Link2, Loader2, Plus, X } from 'lucide-react';
import { isSafeHttpUrl } from '../utils/splitMath.js';

const DEFAULT_TAG_OPTIONS = ['#Consumable', '#Experience', '#Upgrade', '#ZeroClutter'];

export default function PitchForm({ onPinPitch, disabled = false }) {
  const [inputTitle, setInputTitle] = useState('');
  const [inputPrice, setInputPrice] = useState('');
  const [inputUrl, setInputUrl] = useState('');
  const [inputNote, setInputNote] = useState('');
  const [tagOptions, setTagOptions] = useState(DEFAULT_TAG_OPTIONS);
  const [inputTag, setInputTag] = useState('#Consumable');
  const [addingCustomTag, setAddingCustomTag] = useState(false);
  const [customTagDraft, setCustomTagDraft] = useState('');
  const [scrapedImage, setScrapedImage] = useState(null);
  const [scraping, setScraping] = useState(false);
  const [scrapeFeedback, setScrapeFeedback] = useState(null);

  const handleAddCustomTag = () => {
    const cleaned = customTagDraft.trim().replace(/\s+/g, '').slice(0, 32);
    if (!cleaned) {
      setAddingCustomTag(false);
      return;
    }
    const normalized = cleaned.startsWith('#') ? cleaned : `#${cleaned}`;
    if (!tagOptions.some((t) => t.toLowerCase() === normalized.toLowerCase())) {
      setTagOptions((prev) => [...prev, normalized]);
    }
    const existing = tagOptions.find(
      (t) => t.toLowerCase() === normalized.toLowerCase()
    );
    setInputTag(existing || normalized);
    setCustomTagDraft('');
    setAddingCustomTag(false);
  };

  const handleFetchLink = async () => {
    const trimmedUrl = inputUrl.trim();
    if (!trimmedUrl) {
      setScrapeFeedback({
        type: 'error',
        text: 'Paste an http(s) product or experience link first.',
      });
      return;
    }

    setScraping(true);
    setScrapeFeedback(null);

    try {
      const res = await fetch(`/api/scrape?url=${encodeURIComponent(trimmedUrl)}`);
      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        setScrapeFeedback({
          type: 'error',
          text: data?.error || 'Could not fetch metadata for that URL.',
        });
        return;
      }

      if (data.title) {
        setInputTitle(data.title);
      }
      if (isSafeHttpUrl(data.url)) {
        setInputUrl(data.url.trim());
      }
      setScrapedImage(isSafeHttpUrl(data.image) ? data.image.trim() : null);

      // Keep inputPrice as "" when server returns price: null
      if (typeof data.price === 'number' && Number.isFinite(data.price)) {
        setInputPrice(String(data.price));
      }

      setScrapeFeedback({
        type: data.fallback ? 'fallback' : 'ok',
        text: data.fallback
          ? 'Link reached with fallback card — verify title & price before pinning.'
          : 'Fetched product details from link.',
      });
    } catch {
      setScrapeFeedback({
        type: 'error',
        text: 'Network error fetching link details. You can still pin manually.',
      });
    } finally {
      setScraping(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = inputTitle.trim();
    if (!title || disabled) return;

    const rawPrice = inputPrice.trim();
    const numericPrice =
      rawPrice === '' ? 0 : Math.max(0, Number.isFinite(Number(rawPrice)) ? Number(rawPrice) : 0);

    onPinPitch({
      title,
      price: Number(numericPrice.toFixed(2)),
      url: inputUrl.trim(),
      image: scrapedImage,
      tag: inputTag,
      note: inputNote.trim(),
    });

    setInputTitle('');
    setInputPrice('');
    setInputUrl('');
    setInputNote('');
    setScrapedImage(null);
    setScrapeFeedback(null);
  };

  const safeScrapedImage = isSafeHttpUrl(scrapedImage) ? scrapedImage.trim() : null;

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-[#FFFDF9] border-[1.5px] border-[#18181B] paper-shadow p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech text-[11px] font-bold uppercase tracking-wider text-[#18181B]/70 flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-[#E84A27]" />
          PIN A NEW IDEA TO THE TABLE
        </span>
        <span className="font-mono-tech text-[11px] text-[#18181B]/50 hidden sm:inline">
          PRESS ENTER TO PIN
        </span>
      </div>

      {/* URL + Fetch Link Details Row */}
      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="url"
          aria-label="Gift link URL"
          placeholder="Optional link (https://...) to auto-fill details"
          value={inputUrl}
          onChange={(e) => setInputUrl(e.target.value)}
          className="flex-1 min-w-0 px-3 py-1.5 bg-[#F6F3EB]/70 border-[1.5px] border-[#18181B]/40 focus:border-[#18181B] font-mono-tech text-[11px] focus:outline-none focus:bg-white"
        />
        <button
          type="button"
          onClick={handleFetchLink}
          disabled={scraping || disabled}
          className="px-3 py-1.5 bg-[#FFFDF9] hover:bg-[#18181B] hover:text-[#F6F3EB] disabled:opacity-60 text-[#18181B] border-[1.5px] border-[#18181B] font-mono-tech text-[11px] font-bold uppercase tracking-wider transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
        >
          {scraping ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Fetching...</span>
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5 text-[#E84A27]" />
              <span>Fetch Link Details</span>
            </>
          )}
        </button>
      </div>

      {scrapeFeedback && (
        <div
          className={`px-2.5 py-1.5 border font-mono-tech text-[11px] ${
            scrapeFeedback.type === 'error'
              ? 'bg-[#FEF2F2] border-[#B91C1C] text-[#B91C1C]'
              : scrapeFeedback.type === 'fallback'
              ? 'bg-[#FFFBEB] border-[#B45309] text-[#B45309]'
              : 'bg-[#F2F7F4] border-[#2F6F4E] text-[#2F6F4E]'
          }`}
        >
          {scrapeFeedback.text}
        </div>
      )}

      {safeScrapedImage && (
        <div className="flex items-center gap-3 p-2 bg-[#F6F3EB] border border-[#18181B]/30">
          <img
            src={safeScrapedImage}
            alt="Scraped preview"
            onError={() => setScrapedImage(null)}
            className="w-12 h-12 object-cover border border-[#18181B] shrink-0"
          />
          <span className="font-mono-tech text-[11px] text-[#18181B]/75 truncate flex-1">
            Thumbnail attached
          </span>
          <button
            type="button"
            onClick={() => setScrapedImage(null)}
            aria-label="Remove thumbnail"
            className="p-1 hover:bg-[#18181B]/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Title, Price & Submit Row */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
        <input
          type="text"
          aria-label="Gift idea title"
          placeholder="Type a thoughtful gift idea..."
          value={inputTitle}
          onChange={(e) => setInputTitle(e.target.value)}
          className="sm:col-span-7 px-3 py-2 bg-[#F6F3EB] border-[1.5px] border-[#18181B] font-editorial text-xl placeholder:text-[#18181B]/40 focus:outline-none focus:bg-white"
        />

        <div className="sm:col-span-2 relative">
          <span className="absolute left-2.5 top-2.5 font-mono-tech text-xs font-bold text-[#18181B]/60">
            $
          </span>
          <input
            type="number"
            min="0"
            step="0.01"
            aria-label="Gift price"
            placeholder="0"
            value={inputPrice}
            onChange={(e) => setInputPrice(e.target.value)}
            className="w-full pl-6 pr-2.5 py-2.5 bg-[#F6F3EB] border-[1.5px] border-[#18181B] font-mono-tech text-xs font-bold focus:outline-none focus:bg-white"
          />
        </div>

        <button
          type="submit"
          disabled={disabled || !inputTitle.trim()}
          className="sm:col-span-3 py-2.5 px-3 bg-[#E84A27] hover:bg-[#18181B] disabled:opacity-50 text-white font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-[#18181B] transition-colors cursor-pointer"
        >
          + Pin Card
        </button>

        <input
          type="text"
          aria-label="Editorial margin note"
          placeholder="Quick note (why it fits, zero clutter, etc.)"
          value={inputNote}
          onChange={(e) => setInputNote(e.target.value)}
          className="sm:col-span-12 px-3 py-1.5 bg-[#F6F3EB]/70 border-[1.5px] border-[#18181B]/40 focus:border-[#18181B] text-xs focus:outline-none focus:bg-white"
        />
      </div>

      {/* Tag Selector Chips */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[#18181B]/55 mr-1">
          CATEGORY:
        </span>
        {tagOptions.map((tag) => {
          const active = inputTag === tag;
          return (
            <button
              key={tag}
              type="button"
              onClick={() => setInputTag(tag)}
              className={`font-mono-tech text-[11px] font-semibold px-2.5 py-0.5 border-[1.5px] transition-colors cursor-pointer ${
                active
                  ? 'bg-[#18181B] text-[#F6F3EB] border-[#18181B]'
                  : 'bg-[#F6F3EB] text-[#18181B]/80 border-[#18181B]/30 hover:border-[#18181B]'
              }`}
            >
              {tag}
            </button>
          );
        })}

        {addingCustomTag ? (
          <div className="inline-flex items-center gap-1">
            <input
              type="text"
              autoFocus
              maxLength={32}
              aria-label="Custom category name"
              placeholder="#Tech, #Handmade..."
              value={customTagDraft}
              onChange={(e) => setCustomTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomTag();
                } else if (e.key === 'Escape') {
                  setAddingCustomTag(false);
                  setCustomTagDraft('');
                }
              }}
              className="w-32 px-2 py-0.5 bg-white border-[1.5px] border-[#18181B] font-mono-tech text-[11px] text-[#18181B] focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddCustomTag}
              className="font-mono-tech text-[11px] font-bold px-2 py-0.5 bg-[#E84A27] text-white border-[1.5px] border-[#18181B] cursor-pointer"
            >
              Add
            </button>
            <button
              type="button"
              onClick={() => {
                setAddingCustomTag(false);
                setCustomTagDraft('');
              }}
              aria-label="Cancel custom category"
              className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 bg-[#F6F3EB] text-[#18181B] border-[1.5px] border-[#18181B]/40 cursor-pointer"
            >
              ×
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAddingCustomTag(true)}
            className="font-mono-tech text-[11px] font-bold px-2.5 py-0.5 border-[1.5px] border-dashed border-[#18181B]/55 text-[#18181B]/75 hover:border-[#18181B] hover:text-[#E84A27] bg-transparent transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Custom</span>
          </button>
        )}
      </div>
    </form>
  );
}
