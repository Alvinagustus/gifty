import { useState } from 'react';
import { Link2, Loader2, Plus, X } from 'lucide-react';
import { DEFAULT_TAGS } from '../../../shared/giftRules.mjs';
import { fetchLinkDetails } from '../utils/api.js';
import { isSafeHttpUrl, parseAmount } from '../utils/splitMath.js';

export default function PitchForm({ onPinPitch, disabled = false }) {
  const [inputTitle, setInputTitle] = useState('');
  const [inputPrice, setInputPrice] = useState('');
  const [inputUrl, setInputUrl] = useState('');
  const [inputNote, setInputNote] = useState('');
  const [tagOptions, setTagOptions] = useState(DEFAULT_TAGS);
  const [inputTag, setInputTag] = useState(DEFAULT_TAGS[0]);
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
      const data = await fetchLinkDetails(trimmedUrl);

      // A fallback title is just the hostname, so it must not replace what the user typed
      setInputTitle((prev) => (data.fallback && prev.trim() ? prev : data.title || prev));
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
    } catch (err) {
      setScrapeFeedback({
        type: 'error',
        text: `${err.message} You can still pin manually.`,
      });
    } finally {
      setScraping(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const title = inputTitle.trim();
    if (!title || disabled) return;

    const sent = onPinPitch({
      title,
      price: parseAmount(inputPrice) ?? 0,
      url: inputUrl.trim(),
      image: scrapedImage,
      tag: inputTag,
      note: inputNote.trim(),
    });
    // Keep the draft when the connection dropped, so nothing has to be retyped
    if (!sent) return;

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
      className="bg-card border-[1.5px] border-ink paper-shadow p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono-tech text-[11px] font-bold uppercase tracking-wider text-ink/70 flex items-center gap-1.5">
          <Plus className="w-3.5 h-3.5 text-vermilion" />
          PIN A NEW IDEA TO THE TABLE
        </span>
        <span className="font-mono-tech text-[11px] text-ink/70 hidden sm:inline">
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
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !inputTitle.trim()) {
              e.preventDefault();
              handleFetchLink();
            }
          }}
          className="flex-1 min-w-0 px-3 py-1.5 bg-paper/70 border-[1.5px] border-ink/40 focus:border-ink font-mono-tech text-[11px] focus:bg-white"
        />
        <button
          type="button"
          onClick={handleFetchLink}
          disabled={scraping || disabled}
          className="px-3 py-1.5 bg-card hover:bg-ink hover:text-paper disabled:opacity-60 text-ink border-[1.5px] border-ink font-mono-tech text-[11px] font-bold uppercase tracking-wider transition-colors inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
        >
          {scraping ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>Fetching...</span>
            </>
          ) : (
            <>
              <Link2 className="w-3.5 h-3.5 text-vermilion" />
              <span>Fetch Link Details</span>
            </>
          )}
        </button>
      </div>

      {scrapeFeedback && (
        <div
          role="status"
          className={`px-2.5 py-1.5 border font-mono-tech text-[11px] ${
            scrapeFeedback.type === 'error'
              ? 'bg-danger-tint border-danger text-danger'
              : scrapeFeedback.type === 'fallback'
              ? 'bg-warning-tint border-warning text-warning'
              : 'bg-mint border-forest text-forest'
          }`}
        >
          {scrapeFeedback.text}
        </div>
      )}

      {safeScrapedImage && (
        <div className="flex items-center gap-3 p-2 bg-paper border border-ink/30">
          <img
            src={safeScrapedImage}
            alt="Preview from the link"
            onError={() => setScrapedImage(null)}
            className="w-12 h-12 object-cover border border-ink shrink-0"
          />
          <span className="font-mono-tech text-[11px] text-ink/75 truncate flex-1">
            Thumbnail attached
          </span>
          <button
            type="button"
            onClick={() => setScrapedImage(null)}
            aria-label="Remove thumbnail"
            className="p-1 hover:bg-ink/10 cursor-pointer"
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
          maxLength={160}
          placeholder="Type a thoughtful gift idea..."
          value={inputTitle}
          onChange={(e) => setInputTitle(e.target.value)}
          className="sm:col-span-7 px-3 py-2 bg-paper border-[1.5px] border-ink font-editorial text-xl placeholder:text-ink/65 focus:bg-white"
        />

        <div className="sm:col-span-2 relative">
          <span className="absolute left-2.5 top-2.5 font-mono-tech text-xs font-bold text-ink/70">
            $
          </span>
          <input
            type="number"
            inputMode="decimal"
            min="0"
            step="0.01"
            aria-label="Gift price"
            placeholder="0"
            value={inputPrice}
            onChange={(e) => setInputPrice(e.target.value)}
            className="w-full pl-6 pr-2.5 py-2.5 bg-paper border-[1.5px] border-ink font-mono-tech text-xs font-bold focus:bg-white"
          />
        </div>

        <button
          type="submit"
          disabled={disabled || !inputTitle.trim()}
          className="sm:col-span-3 py-2.5 px-3 bg-vermilion hover:bg-ink disabled:opacity-50 text-white font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-ink transition-colors cursor-pointer"
        >
          + Pin Card
        </button>

        <input
          type="text"
          aria-label="Editorial margin note"
          maxLength={400}
          placeholder="Quick note (why it fits, zero clutter, etc.)"
          value={inputNote}
          onChange={(e) => setInputNote(e.target.value)}
          className="sm:col-span-12 px-3 py-1.5 bg-paper/70 border-[1.5px] border-ink/40 focus:border-ink text-xs focus:bg-white"
        />
      </div>

      {/* Tag Selector Chips */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-ink/70 mr-1">
          CATEGORY:
        </span>
        {tagOptions.map((tag) => {
          const active = inputTag === tag;
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={active}
              onClick={() => setInputTag(tag)}
              className={`font-mono-tech text-[11px] font-semibold px-2.5 py-0.5 border-[1.5px] transition-colors cursor-pointer ${
                active
                  ? 'bg-ink text-paper border-ink'
                  : 'bg-paper text-ink/80 border-ink/30 hover:border-ink'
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
              className="w-40 px-2 py-0.5 bg-white border-[1.5px] border-ink font-mono-tech text-[11px] text-ink"
            />
            <button
              type="button"
              onClick={handleAddCustomTag}
              className="font-mono-tech text-[11px] font-bold px-2 py-0.5 bg-vermilion text-white border-[1.5px] border-ink cursor-pointer"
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
              className="font-mono-tech text-[11px] font-bold px-1.5 py-0.5 bg-paper text-ink border-[1.5px] border-ink/40 cursor-pointer"
            >
              ×
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAddingCustomTag(true)}
            className="font-mono-tech text-[11px] font-bold px-2.5 py-0.5 border-[1.5px] border-dashed border-ink/55 text-ink/75 hover:border-ink hover:text-vermilion bg-transparent transition-colors inline-flex items-center gap-1 cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            <span>Custom</span>
          </button>
        )}
      </div>
    </form>
  );
}
