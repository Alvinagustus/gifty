import { useState } from 'react';
import { Plus } from 'lucide-react';
import { parseAmount } from '../utils/splitMath.js';

export default function JoinSplitForm({ userName, onJoin }) {
  const [draftPledge, setDraftPledge] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = (e) => {
    e.preventDefault();
    const pledge = parseAmount(draftPledge);
    if (!pledge) {
      setError('Enter a pledge amount > $0 first.');
      return;
    }
    onJoin(pledge);
  };

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mt-3 p-2.5 bg-paper border-[1.5px] border-dashed border-ink space-y-2"
    >
      <label
        htmlFor="join-pledge"
        className="block font-mono-tech text-[10px] font-bold uppercase tracking-wider text-ink/75"
      >
        JOIN SPLIT AS {userName}
      </label>
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <span
            aria-hidden="true"
            className="absolute left-2 top-1/2 -translate-y-1/2 font-mono-tech text-xs font-bold text-ink/70"
          >
            $
          </span>
          <input
            id="join-pledge"
            type="number"
            inputMode="decimal"
            min="0.01"
            step="0.01"
            placeholder="Your pledge amount"
            aria-invalid={Boolean(error)}
            value={draftPledge}
            onChange={(e) => {
              setDraftPledge(e.target.value);
              setError('');
            }}
            className="w-full pl-5 pr-2 py-1.5 bg-white border-[1.5px] border-ink font-mono-tech text-xs font-bold text-ink"
          />
        </div>
        <button
          type="submit"
          className="px-3 py-1.5 bg-forest hover:bg-ink text-white font-mono-tech text-[11px] font-bold uppercase border-[1.5px] border-ink inline-flex items-center gap-1 cursor-pointer transition-colors"
        >
          <Plus className="w-3 h-3" />
          <span>I&apos;M IN</span>
        </button>
      </div>
      {error && (
        <div role="alert" className="font-mono-tech text-[10px] font-bold text-danger">
          {error}
        </div>
      )}
    </form>
  );
}
