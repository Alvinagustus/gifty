import { useState } from 'react';

export default function NameBar({
  roomCode,
  isEditing = false,
  initialName = '',
  onSave,
  onDismiss,
}) {
  const [draftName, setDraftName] = useState(initialName);

  const handleSubmit = (e) => {
    e.preventDefault();
    const cleaned = draftName.trim().slice(0, 40);
    if (cleaned) onSave(cleaned);
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mb-6 bg-card border-[1.5px] border-ink paper-shadow p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="min-w-0">
        <div className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-vermilion">
          {isEditing
            ? `UPDATE YOUR DISPLAY NAME • #${roomCode}`
            : `JOINING TABLE #${roomCode} • NO SIGNUP`}
        </div>
        <label
          htmlFor="display-name"
          className="block font-editorial text-2xl leading-tight text-ink"
        >
          What name should appear on the split receipt?
        </label>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <input
          id="display-name"
          type="text"
          maxLength={40}
          autoFocus={isEditing}
          autoComplete="given-name"
          placeholder="e.g., Budi, Sari, Raka"
          value={draftName}
          onChange={(e) => setDraftName(e.target.value)}
          className="w-44 sm:w-52 px-3 py-2 bg-paper border-[1.5px] border-ink text-sm font-semibold text-ink placeholder:text-ink/65 focus:bg-white"
        />
        <button
          type="submit"
          disabled={!draftName.trim()}
          className="px-3.5 py-2 bg-ink hover:bg-vermilion disabled:opacity-50 text-paper font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-ink transition-colors cursor-pointer"
        >
          Save Name
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss name prompt"
          className="px-2.5 py-2 bg-paper hover:bg-ink/10 text-ink font-mono-tech text-xs font-bold border-[1.5px] border-ink cursor-pointer"
        >
          ×
        </button>
      </div>
    </form>
  );
}
