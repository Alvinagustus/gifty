import React from 'react';
import { Check, Copy, Pencil, Radio } from 'lucide-react';

export default function Masthead({
  screen,
  room,
  userName = 'You',
  lastRoomCode = null,
  hasLastRoom = false,
  connected = false,
  connectionStatus = 'idle',
  clientsOnline = 0,
  tickerLog = '',
  copiedRoom = false,
  onBrandClick,
  onCopyRoomCode,
  onEditNameClick,
  onSimulateLiveFriend,
  onToggleView,
}) {
  const activeCode = room?.code || lastRoomCode || 'ALEX-88';
  const friends = room?.friends || [];

  const statusDotClass =
    screen === 'landing'
      ? 'bg-[#2F6F4E]'
      : connected
      ? 'bg-[#2F6F4E]'
      : connectionStatus === 'error'
      ? 'bg-[#B91C1C]'
      : 'bg-[#D97706]';

  const onlineFriendsCount = friends.filter((f) => Boolean(f.online)).length;
  const displayOnlineCount = Math.max(clientsOnline, onlineFriendsCount);

  const statusLabel =
    screen === 'landing'
      ? 'WS://SYNC • NO SIGNUP'
      : connected
      ? `LIVE (${displayOnlineCount} ONLINE) • WS://SYNC`
      : connectionStatus === 'reconnecting'
      ? 'RECONNECTING • WS://SYNC'
      : connectionStatus === 'error'
      ? 'DISCONNECTED • WS://SYNC'
      : 'CONNECTING • WS://SYNC';

  return (
    <header className="sticky top-0 z-40 bg-[#F6F3EB]/95 backdrop-blur-xs border-b-[1.5px] border-[#18181B]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
        {/* Left: Brand + Room Code */}
        <div className="flex items-center gap-3 sm:gap-4">
          <button
            type="button"
            onClick={onBrandClick}
            className="group flex items-center gap-2.5 cursor-pointer"
          >
            <svg
              width="34"
              height="34"
              viewBox="0 0 48 48"
              fill="none"
              aria-hidden="true"
              className="shrink-0 -rotate-6 group-hover:rotate-0 transition-transform duration-150 drop-shadow-[2px_2px_0px_#18181B]"
            >
              <path
                d="M24 3L27.8 5.6L32.4 5L34.7 9L39 10.6L39.4 15.2L42.8 18.4L41.2 22.8L43 27.1L39.6 30.3L39.2 34.9L34.9 36.5L32.6 40.5L28 39.9L24.2 42.5L20.4 39.9L15.8 40.5L13.5 36.5L9.2 34.9L8.8 30.3L5.4 27.1L7.2 22.8L5.6 18.4L9 15.2L9.4 10.6L13.7 9L16 5L20.6 5.6L24 3Z"
                fill="#E84A27"
                stroke="#18181B"
                strokeWidth="2.2"
                strokeLinejoin="round"
              />
              <circle
                cx="24"
                cy="22.8"
                r="13.5"
                stroke="#FFFDF9"
                strokeWidth="1.3"
                strokeDasharray="2.5 2"
              />
              <text
                x="24"
                y="29.8"
                textAnchor="middle"
                fill="#FFFDF9"
                fontFamily="Georgia, serif"
                fontStyle="italic"
                fontSize="24"
              >
                g.
              </text>
            </svg>
            <span className="font-editorial text-3xl sm:text-4xl leading-none tracking-tight text-[#18181B] group-hover:text-[#E84A27] transition-colors">
              gifty<span className="text-[#E84A27]">.</span>
            </span>
          </button>

          {screen === 'room' && (
            <>
              <span className="h-5 w-[1.5px] bg-[#18181B]/25 hidden sm:inline-block" />

              <button
                type="button"
                onClick={onCopyRoomCode}
                title="Click to copy invite link"
                className="font-mono-tech text-xs font-semibold px-2.5 py-1 bg-white border-[1.5px] border-[#18181B] paper-shadow-sm hover:bg-[#E84A27] hover:text-white transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                <span>#{activeCode}</span>
                {copiedRoom ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </button>
            </>
          )}
        </div>

        {/* Center/Right: Sticker Avatars + Live Friend Simulator + Screen Toggle */}
        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {screen === 'room' && friends.length > 0 && (
            <div className="hidden md:flex items-center -space-x-1.5 mr-1">
              {friends.map((f, idx) => (
                <div
                  key={f.id}
                  title={`${f.name} — ${f.online ? 'Online' : 'Offline'}`}
                  style={{
                    backgroundColor: f.badgeBg || '#18181B',
                    color: f.badgeText || '#F6F3EB',
                    transform: `rotate(${idx % 2 === 0 ? '-4deg' : '4deg'})`,
                  }}
                  className="relative w-8 h-8 rounded-full border-[1.5px] border-[#18181B] font-mono-tech text-[11px] font-bold flex items-center justify-center shadow-xs"
                >
                  {f.code}
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border border-[#18181B] ${
                      f.online ? 'bg-[#2F6F4E]' : 'bg-[#D4D4D8]'
                    }`}
                  />
                </div>
              ))}
            </div>
          )}

          {screen === 'room' && onEditNameClick && (
            <button
              type="button"
              onClick={onEditNameClick}
              title="Change your display name on this table"
              className="font-mono-tech text-xs font-semibold px-2.5 py-1.5 bg-[#F6F3EB] hover:bg-[#18181B] text-[#18181B] hover:text-[#F6F3EB] border-[1.5px] border-[#18181B] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <span className="max-w-[90px] truncate">{userName}</span>
              <Pencil className="w-3 h-3 opacity-75" />
            </button>
          )}

          {screen === 'room' &&
            (String(activeCode || '').toUpperCase().startsWith('DEMO-') ||
              String(activeCode || '').toUpperCase() === 'ALEX-88') && (
              <button
                type="button"
                onClick={onSimulateLiveFriend}
                className="font-mono-tech text-xs font-semibold px-3 py-1.5 bg-[#FFFDF9] hover:bg-[#18181B] text-[#18181B] hover:text-[#F6F3EB] border-[1.5px] border-[#18181B] paper-shadow-sm active:translate-x-[1px] active:translate-y-[1px] transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 text-[#E84A27]" />
                <span>Simulate Live Friend</span>
              </button>
            )}

          {(screen === 'room' || hasLastRoom) && (
            <button
              type="button"
              onClick={onToggleView}
              className="font-mono-tech text-xs font-semibold px-3 py-1.5 bg-[#E84A27] text-white border-[1.5px] border-[#18181B] paper-shadow-sm hover:brightness-95 transition-all cursor-pointer"
            >
              {screen === 'room' ? '+ New Gift Tag' : '← Back to Table'}
            </button>
          )}
        </div>
      </div>

      {/* Live WebSocket Ticker Strip */}
      <div className="bg-[#18181B] text-[#F6F3EB] px-4 sm:px-6 py-1.5 border-t border-[#18181B]">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4 font-mono-tech text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`inline-block w-2 h-2 rounded-full ${statusDotClass} animate-pulse shrink-0`}
            />
            <span className="truncate">
              {tickerLog || 'Ready to open a shared gifting table'}
            </span>
          </div>
          <span className="text-[#F6F3EB]/75 shrink-0">
            <span className="hidden sm:inline">{statusLabel}</span>
            <span className="sm:hidden">
              {screen === 'room' && connected ? `LIVE (${displayOnlineCount})` : 'WS://SYNC'}
            </span>
          </span>
        </div>
      </div>
    </header>
  );
}
