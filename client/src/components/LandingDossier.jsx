import React, { useState } from 'react';
import { Radio, Sparkles } from 'lucide-react';

export default function LandingDossier({
  onCreateRoom,
  onTryDemoRoom,
  onReturnToTable,
  lastRoomCode = null,
  lastRoomTitle = null,
  busyAction = null,
  errorMessage = null,
}) {
  const [draftTitle, setDraftTitle] = useState('');
  const [draftOccasion, setDraftOccasion] = useState('Birthday');
  const [draftBudget, setDraftBudget] = useState('90');
  const [draftHostName, setDraftHostName] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (busyAction) return;
    await onCreateRoom({
      title: draftTitle.trim() || "Maya's Housewarming",
      occasion: draftOccasion,
      targetBudget: Math.max(10, Number(draftBudget) || 90),
      hostName: draftHostName.trim() || 'You',
    });
  };

  const returnCode = lastRoomCode || 'ALEX-88';
  const returnTitle =
    lastRoomTitle ||
    (returnCode === 'ALEX-88'
      ? "Alex’s 28th Birthday Table"
      : `Table #${returnCode}`);

  return (
    <main className="max-w-5xl mx-auto px-4 sm:px-6 py-10 sm:py-16">
      <div className="grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Editorial Pitch */}
        <div className="md:col-span-6 space-y-5">
          <div className="font-mono-tech text-xs uppercase tracking-widest text-[#E84A27] font-bold">
            ISSUE NO. 01 • GROUP GIFTING TABLE
          </div>

          <h1 className="font-editorial text-5xl sm:text-6xl leading-[0.98] text-[#18181B]">
            One shared table to pick a gift they’ll actually keep.
          </h1>

          <p className="text-sm sm:text-base text-[#18181B]/80 leading-relaxed">
            No buried WhatsApp links, no awkward group-chat vetoes, and no chasing
            friends for Venmo math. Pin ideas like index cards, stamp out clutter,
            and split the receipt live.
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={onTryDemoRoom}
              disabled={Boolean(busyAction)}
              className="px-5 py-3 bg-[#E84A27] hover:bg-[#18181B] disabled:opacity-60 text-white font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-[#18181B] paper-shadow transition-colors inline-flex items-center gap-2 cursor-pointer"
            >
              <Radio className="w-4 h-4" />
              <span>
                {busyAction === 'demo'
                  ? 'Opening Live Demo...'
                  : 'Try Live Demo Room'}
              </span>
            </button>
          </div>

          {lastRoomCode && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onReturnToTable}
                className="font-mono-tech text-xs font-bold underline underline-offset-4 hover:text-[#E84A27] cursor-pointer text-left"
              >
                → Return to {returnTitle} (#{returnCode})
              </button>
            </div>
          )}
        </div>

        {/* Physical Gift-Tag Dossier Form */}
        <div className="md:col-span-6">
          <form
            onSubmit={handleSubmit}
            className="relative bg-[#FFFDF9] border-[1.5px] border-[#18181B] paper-shadow-lg p-6 sm:p-8"
          >
            {/* Punch-hole grommet decoration */}
            <div className="flex items-center justify-between border-b-[1.5px] border-dashed border-[#18181B]/30 pb-4 mb-6">
              <span className="font-mono-tech text-xs font-bold uppercase tracking-wider">
                NEW GIFT DOSSIER
              </span>
              <div
                aria-hidden="true"
                className="w-5 h-5 rounded-full bg-[#F6F3EB] border-[1.5px] border-[#18181B]"
              />
            </div>

            {errorMessage && (
              <div
                role="alert"
                className="mb-4 px-3 py-2 bg-[#FEF2F2] border-[1.5px] border-[#B91C1C] font-mono-tech text-xs text-[#B91C1C]"
              >
                {errorMessage}
              </div>
            )}

            <div className="space-y-4">
              <div>
                <label
                  htmlFor="dossier-title"
                  className="block font-mono-tech text-[11px] font-bold uppercase tracking-wider mb-1.5"
                >
                  01 / Recipient &amp; Occasion
                </label>
                <input
                  id="dossier-title"
                  type="text"
                  required
                  placeholder="e.g., Maya's Housewarming"
                  value={draftTitle}
                  onChange={(e) => setDraftTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-[#F6F3EB] border-[1.5px] border-[#18181B] font-editorial text-2xl placeholder:text-[#18181B]/35 focus:outline-none focus:bg-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label
                    htmlFor="dossier-occasion"
                    className="block font-mono-tech text-[11px] font-bold uppercase tracking-wider mb-1.5"
                  >
                    02 / Tag
                  </label>
                  <select
                    id="dossier-occasion"
                    value={draftOccasion}
                    onChange={(e) => setDraftOccasion(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#F6F3EB] border-[1.5px] border-[#18181B] font-mono-tech text-xs font-semibold focus:outline-none"
                  >
                    <option value="Birthday">BIRTHDAY</option>
                    <option value="Farewell">FAREWELL</option>
                    <option value="Wedding">WEDDING</option>
                    <option value="Holiday">HOLIDAY</option>
                    <option value="Just Because">JUST BECAUSE</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="dossier-budget"
                    className="block font-mono-tech text-[11px] font-bold uppercase tracking-wider mb-1.5"
                  >
                    03 / Target ($)
                  </label>
                  <input
                    id="dossier-budget"
                    type="number"
                    min="10"
                    max="5000"
                    value={draftBudget}
                    onChange={(e) => setDraftBudget(e.target.value)}
                    className="w-full px-3 py-2.5 bg-[#F6F3EB] border-[1.5px] border-[#18181B] font-mono-tech text-xs font-bold focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="dossier-host"
                  className="block font-mono-tech text-[11px] font-bold uppercase tracking-wider mb-1.5"
                >
                  04 / Your Name (Optional)
                </label>
                <input
                  id="dossier-host"
                  type="text"
                  maxLength={40}
                  placeholder="You"
                  value={draftHostName}
                  onChange={(e) => setDraftHostName(e.target.value)}
                  className="w-full px-3 py-2 bg-[#F6F3EB] border-[1.5px] border-[#18181B] font-mono-tech text-xs focus:outline-none focus:bg-white"
                />
              </div>

              <button
                type="submit"
                disabled={Boolean(busyAction)}
                className="w-full mt-2 py-3 px-4 bg-[#18181B] hover:bg-[#E84A27] disabled:opacity-60 text-[#F6F3EB] font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-[#18181B] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>
                  {busyAction === 'create'
                    ? 'Creating Table...'
                    : 'Tear Off & Open Table'}
                </span>
                <Sparkles className="w-3.5 h-3.5" />
              </button>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
}
