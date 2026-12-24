export function RoomNotFound({ roomCode, onNavigate }) {
  return (
    <main className="max-w-xl mx-auto px-4 sm:px-6 py-16">
      <div className="bg-card border-[1.5px] border-ink paper-shadow-lg p-7 space-y-4">
        <div className="font-mono-tech text-xs font-bold uppercase tracking-wider text-danger">
          TABLE NOT FOUND • #{roomCode}
        </div>
        <h1 className="font-editorial text-4xl leading-tight text-ink">
          We couldn’t find that gifting table.
        </h1>
        <p className="text-sm text-ink/75">
          Double-check the room code or tear off a fresh gift dossier to start a new table.
        </p>
        <div className="flex flex-wrap gap-3 pt-2">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="px-4 py-2.5 bg-ink text-paper font-mono-tech text-xs font-bold uppercase border-[1.5px] border-ink cursor-pointer"
          >
            + New Gift Tag
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/room/ALEX-88')}
            className="px-4 py-2.5 bg-vermilion text-white font-mono-tech text-xs font-bold uppercase border-[1.5px] border-ink cursor-pointer"
          >
            Open #ALEX-88 Table
          </button>
        </div>
      </div>
    </main>
  );
}

export function RoomLoading({ roomCode }) {
  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
      <div
        role="status"
        className="bg-card border-[1.5px] border-ink paper-shadow p-8 max-w-md mx-auto text-center space-y-2"
      >
        <div className="font-mono-tech text-xs font-bold uppercase tracking-wider text-vermilion">
          SYNCING TABLE #{roomCode}
        </div>
        <p className="font-editorial text-3xl text-ink">
          Setting out the index cards...
        </p>
      </div>
    </main>
  );
}
