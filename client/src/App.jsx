import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Masthead from './components/Masthead.jsx';
import LandingDossier from './components/LandingDossier.jsx';
import PitchForm from './components/PitchForm.jsx';
import PitchCard from './components/PitchCard.jsx';
import SplitReceipt from './components/SplitReceipt.jsx';
import { useRoomSocket } from './hooks/useRoomSocket.js';
import {
  compareByVotesAndCreatedAt,
  computeSplit,
  formatCurrency,
  selectActiveGift,
} from './utils/splitMath.js';

const CLIENT_ID_STORAGE_KEY = 'gifty:clientId';
const USER_NAME_STORAGE_KEY = 'gifty:userName';
const LAST_ROOM_CODE_KEY = 'gifty:lastRoomCode';
const LAST_ROOM_TITLE_KEY = 'gifty:lastRoomTitle';

function getOrCreateClientId() {
  try {
    const existing = window.sessionStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (existing) return existing;
    const generated =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? `u-${crypto.randomUUID().slice(0, 8)}`
        : `u-${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem(CLIENT_ID_STORAGE_KEY, generated);
    return generated;
  } catch {
    return `u-${Math.random().toString(36).slice(2, 10)}`;
  }
}

function getStoredUserName() {
  try {
    return window.sessionStorage.getItem(USER_NAME_STORAGE_KEY) || 'You';
  } catch {
    return 'You';
  }
}

function hasStoredUserName() {
  try {
    const val = window.sessionStorage.getItem(USER_NAME_STORAGE_KEY);
    return Boolean(val && val.trim());
  } catch {
    return false;
  }
}

function getStoredLastRoom() {
  try {
    const code = window.localStorage.getItem(LAST_ROOM_CODE_KEY);
    if (!code) return { code: null, title: null };
    return {
      code,
      title: window.localStorage.getItem(LAST_ROOM_TITLE_KEY) || null,
    };
  } catch {
    return { code: null, title: null };
  }
}

function parseRoute(pathname) {
  const match = String(pathname || '').match(/^\/room\/([A-Za-z0-9-]+)\/?$/);
  if (match) {
    return {
      screen: 'room',
      roomCode: match[1].toUpperCase(),
    };
  }
  return {
    screen: 'landing',
    roomCode: null,
  };
}

async function copyTextSafely(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand('copy');
    document.body.removeChild(textarea);
    return true;
  } catch {
    return false;
  }
}

export default function App() {
  const [clientId] = useState(() => getOrCreateClientId());
  const [userName, setUserName] = useState(() => getStoredUserName());
  const [hasNamedSelf, setHasNamedSelf] = useState(() => hasStoredUserName());
  const [showNameEditor, setShowNameEditor] = useState(false);
  const [draftDisplayName, setDraftDisplayName] = useState(() =>
    hasStoredUserName() ? getStoredUserName() : ''
  );
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));
  const [lastRoom, setLastRoom] = useState(() => getStoredLastRoom());

  const [filterMode, setFilterMode] = useState('all'); // 'all' | 'clean' | 'stamped'
  const [busyAction, setBusyAction] = useState(null);
  const [landingError, setLandingError] = useState(null);
  const [copiedRoom, setCopiedRoom] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);
  const [localNotice, setLocalNotice] = useState('');

  // Sync route on browser back/forward
  useEffect(() => {
    const handlePopState = () => {
      setRoute(parseRoute(window.location.pathname));
      setFilterMode('all');
      setLandingError(null);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigateTo = useCallback((path, { replace = false } = {}) => {
    if (replace) {
      window.history.replaceState({}, '', path);
    } else {
      window.history.pushState({}, '', path);
    }
    const urlObj = new URL(path, window.location.origin);
    setRoute(parseRoute(urlObj.pathname));
    setFilterMode('all');
    setLandingError(null);
  }, []);

  const handleInitialSync = useCallback((payload, sendFn) => {
    const currentRoute = parseRoute(window.location.pathname);
    if (currentRoute.screen !== 'room' || !currentRoute.roomCode) return;

    const searchParams = new URLSearchParams(window.location.search);
    if (searchParams.get('demo') === '1' && payload?.room?.isDemo) {
      sendFn('TRIGGER_DEMO_BOTS', {});
      window.history.replaceState({}, '', `/room/${currentRoute.roomCode}`);
    }
  }, []);

  const handleSocketError = useCallback((message) => {
    if (!message) return;
    setLocalNotice(`Notice: ${message}`);
    setTimeout(() => {
      setLocalNotice((prev) => (prev === `Notice: ${message}` ? '' : prev));
    }, 3200);
  }, []);

  const {
    room,
    selfMemberId,
    clientsOnline,
    connected,
    connectionStatus,
    roomError,
    sendEvent,
  } = useRoomSocket({
    roomCode: route.screen === 'room' ? route.roomCode : null,
    userName,
    clientId,
    onInitialSync: handleInitialSync,
    onSocketError: handleSocketError,
  });

  // Remember last visited room in localStorage
  useEffect(() => {
    if (room?.code) {
      setLastRoom({ code: room.code, title: room.title });
      try {
        window.localStorage.setItem(LAST_ROOM_CODE_KEY, room.code);
        if (room.title) {
          window.localStorage.setItem(LAST_ROOM_TITLE_KEY, room.title);
        }
      } catch {
        // Ignore storage quota issues
      }
    }
  }, [room?.code, room?.title]);

  // Clear ephemeral local copy notice whenever server pushes a fresh tickerLog
  useEffect(() => {
    if (room?.tickerLog) {
      setLocalNotice('');
    }
  }, [room?.tickerLog]);

  const showTransientNotice = useCallback((msg) => {
    setLocalNotice(msg);
    setTimeout(() => {
      setLocalNotice((prev) => (prev === msg ? '' : prev));
    }, 2400);
  }, []);

  const handleCreateRoom = async ({ title, occasion, targetBudget, hostName }) => {
    setBusyAction('create');
    setLandingError(null);

    const cleanHost = (hostName || 'You').trim() || 'You';
    setUserName(cleanHost);
    setHasNamedSelf(true);
    setShowNameEditor(false);
    setDraftDisplayName(cleanHost);
    try {
      window.sessionStorage.setItem(USER_NAME_STORAGE_KEY, cleanHost);
    } catch {
      // Ignore storage error
    }

    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          occasion,
          targetBudget,
          hostName: cleanHost,
          clientId,
          seedDemo: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.code) {
        throw new Error(data?.error || 'Could not create gift table.');
      }
      navigateTo(`/room/${data.code}`);
    } catch (err) {
      setLandingError(err.message || 'Could not create gift table.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTryDemoRoom = async () => {
    setBusyAction('demo');
    setLandingError(null);
    setHasNamedSelf(true);
    setShowNameEditor(false);

    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          hostName: userName,
          clientId,
          seedDemo: true,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.code) {
        throw new Error(data?.error || 'Could not open demo table.');
      }
      navigateTo(`/room/${data.code}?demo=1`);
    } catch (err) {
      setLandingError(err.message || 'Could not open demo table.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReturnToTable = () => {
    const code = lastRoom.code || 'ALEX-88';
    navigateTo(`/room/${code}`);
  };

  const handleToggleView = () => {
    if (route.screen === 'room') {
      navigateTo('/');
    } else {
      handleReturnToTable();
    }
  };

  const handleBrandClick = () => {
    if (route.screen === 'room') {
      navigateTo('/');
    }
  };

  const handleCopyRoomCode = async () => {
    const code = room?.code || route.roomCode || 'ALEX-88';
    const inviteUrl = `${window.location.origin}/room/${code}`;
    await copyTextSafely(inviteUrl);
    setCopiedRoom(true);
    showTransientNotice(`Copied invite link for #${code}`);
    setTimeout(() => setCopiedRoom(false), 2000);
  };

  const handleSaveDisplayName = (e) => {
    e.preventDefault();
    const cleaned = draftDisplayName.trim().slice(0, 40);
    if (!cleaned) return;
    setUserName(cleaned);
    setHasNamedSelf(true);
    setShowNameEditor(false);
    try {
      window.sessionStorage.setItem(USER_NAME_STORAGE_KEY, cleaned);
    } catch {
      // Ignore storage error
    }
    sendEvent('UPDATE_NAME', { name: cleaned });
    showTransientNotice(`Joined table as ${cleaned}`);
  };

  const handleOpenNameEditor = () => {
    setDraftDisplayName(userName === 'You' ? '' : userName);
    setShowNameEditor((prev) => !prev);
  };

  const handlePinPitch = (pitchInput) => {
    sendEvent('ADD_PITCH', {
      ...pitchInput,
      pitchedBy: userName,
    });
  };

  const handleToggleUpvote = (pitchId) => {
    sendEvent('VOTE_GIFT', {
      pitchId,
    });
  };

  const handleToggleStamp = (pitchId, stamp) => {
    sendEvent('VETO_GIFT', {
      pitchId,
      stamp,
    });
  };

  const handleToggleLock = (pitchId) => {
    sendEvent('LOCK_WINNER', {
      pitchId,
    });
  };

  const handleToggleFriendIn = (friend) => {
    sendEvent('TOGGLE_CHIP_IN', {
      friendId: friend.id,
      isIn: !friend.isIn,
    });
  };

  const handleChangePledge = (friend, pledge) => {
    sendEvent('TOGGLE_CHIP_IN', {
      friendId: friend.id,
      pledge,
    });
  };

  const handleRemoveContributor = (friend) => {
    sendEvent('REMOVE_CONTRIBUTOR', {
      friendId: friend.id,
    });
  };

  const handleJoinContributor = (pledge) => {
    sendEvent('JOIN_CONTRIBUTOR', {
      name: userName,
      pledge,
    });
  };

  const handleSimulateLiveFriend = () => {
    sendEvent('TRIGGER_DEMO_BOTS', {});
  };

  const pitches = room?.pitches || [];
  const friends = room?.friends || [];

  const visiblePitches = useMemo(() => {
    return pitches
      .map((item, idx) => ({ item, idx }))
      .filter(({ item }) => {
        if (filterMode === 'clean') return !item.stamp;
        if (filterMode === 'stamped') return Boolean(item.stamp);
        return true;
      })
      .sort((a, b) => {
        if (Boolean(a.item.locked) !== Boolean(b.item.locked)) {
          return a.item.locked ? -1 : 1;
        }
        if (Boolean(a.item.stamp) !== Boolean(b.item.stamp)) {
          return a.item.stamp ? 1 : -1;
        }
        return compareByVotesAndCreatedAt(a.item, b.item, a.idx, b.idx);
      })
      .map(({ item }) => item);
  }, [pitches, filterMode]);

  const selectedGift = useMemo(() => selectActiveGift(pitches), [pitches]);

  const activeSplit = useMemo(
    () => computeSplit(selectedGift ? selectedGift.price : 0, friends),
    [selectedGift, friends]
  );

  const handleCopySplitSummary = async () => {
    if (!selectedGift || !room) return;

    const activeFriends = friends.filter((f) => Boolean(f.isIn));
    const lines = [
      `GIFTY SPLIT RECEIPT — ${room.title.toUpperCase()}`,
      `----------------------------------------`,
      `Gift: ${selectedGift.title} (${selectedGift.isFinal ? 'LOCKED WINNER' : 'LEADING CONTENDER'})`,
      `Total: ${formatCurrency(activeSplit.giftTotal)}`,
      `Splitting (${activeSplit.activeCount}):`,
    ];

    if (activeFriends.length === 0) {
      lines.push(`- Nobody opted in yet`);
    } else {
      for (const f of activeFriends) {
        const isCustom =
          f.pledge !== null &&
          f.pledge !== undefined &&
          f.pledge !== '' &&
          Number.isFinite(Number(f.pledge)) &&
          Number(f.pledge) >= 0;
        const amt = activeSplit.perFriendAmounts?.[f.id] ?? 0;
        lines.push(
          `- ${f.name}: ${formatCurrency(amt)} (${
            isCustom ? 'custom pledge' : 'equal split'
          })`
        );
      }
    }

    if (activeSplit.equalCount > 0) {
      lines.push(`Equal share each: ${formatCurrency(activeSplit.eachEqualOwes)}`);
    }
    if (activeSplit.uncoveredAmount > 0) {
      lines.push(`Uncovered balance: ${formatCurrency(activeSplit.uncoveredAmount)}`);
    }
    if (activeSplit.overfundedAmount > 0) {
      lines.push(`Overfunded by: ${formatCurrency(activeSplit.overfundedAmount)}`);
    }
    if (selectedGift.url) {
      lines.push(`Link: ${selectedGift.url}`);
    }

    await copyTextSafely(lines.join('\n'));
    setCopiedReceipt(true);
    showTransientNotice('Split Receipt copied to clipboard for WhatsApp / iMessage');
    setTimeout(() => setCopiedReceipt(false), 2200);
  };

  const tickerText =
    route.screen === 'landing'
      ? localNotice ||
        'Zero-signup collaborative gift rooms • Pin cards, stamp out clutter, split live'
      : localNotice ||
        room?.tickerLog ||
        `Connecting to room #${route.roomCode}...`;

  return (
    <div className="min-h-screen text-[#18181B] selection:bg-[#E84A27] selection:text-white">
      <Masthead
        screen={route.screen}
        room={room}
        userName={userName}
        lastRoomCode={route.roomCode || lastRoom.code}
        hasLastRoom={Boolean(lastRoom.code)}
        connected={connected}
        connectionStatus={connectionStatus}
        clientsOnline={clientsOnline}
        tickerLog={tickerText}
        copiedRoom={copiedRoom}
        onBrandClick={handleBrandClick}
        onCopyRoomCode={handleCopyRoomCode}
        onEditNameClick={handleOpenNameEditor}
        onSimulateLiveFriend={handleSimulateLiveFriend}
        onToggleView={handleToggleView}
      />

      {route.screen === 'landing' ? (
        <LandingDossier
          onCreateRoom={handleCreateRoom}
          onTryDemoRoom={handleTryDemoRoom}
          onReturnToTable={handleReturnToTable}
          lastRoomCode={lastRoom.code}
          lastRoomTitle={lastRoom.title}
          busyAction={busyAction}
          errorMessage={landingError}
        />
      ) : roomError ? (
        <main className="max-w-xl mx-auto px-4 sm:px-6 py-16">
          <div className="bg-[#FFFDF9] border-[1.5px] border-[#18181B] paper-shadow-lg p-7 space-y-4">
            <div className="font-mono-tech text-xs font-bold uppercase tracking-wider text-[#B91C1C]">
              TABLE NOT FOUND • #{route.roomCode}
            </div>
            <h1 className="font-editorial text-4xl leading-tight text-[#18181B]">
              We couldn’t find that gifting table.
            </h1>
            <p className="text-sm text-[#18181B]/75">
              Double-check the room code or tear off a fresh gift dossier to start a new table.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => navigateTo('/')}
                className="px-4 py-2.5 bg-[#18181B] text-[#F6F3EB] font-mono-tech text-xs font-bold uppercase border-[1.5px] border-[#18181B] cursor-pointer"
              >
                + New Gift Tag
              </button>
              <button
                type="button"
                onClick={() => navigateTo('/room/ALEX-88')}
                className="px-4 py-2.5 bg-[#E84A27] text-white font-mono-tech text-xs font-bold uppercase border-[1.5px] border-[#18181B] cursor-pointer"
              >
                Open #ALEX-88 Table
              </button>
            </div>
          </div>
        </main>
      ) : !room ? (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
          <div className="bg-[#FFFDF9] border-[1.5px] border-[#18181B] paper-shadow p-8 max-w-md mx-auto text-center space-y-2">
            <div className="font-mono-tech text-xs font-bold uppercase tracking-wider text-[#E84A27]">
              SYNCING TABLE #{route.roomCode}
            </div>
            <p className="font-editorial text-3xl text-[#18181B]">
              Setting out the index cards...
            </p>
          </div>
        </main>
      ) : (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 py-7 sm:py-9">
          {/* Quick Display-Name Join Bar (when joining via shared link or editing name) */}
          {(showNameEditor || !hasNamedSelf) && (
            <form
              onSubmit={handleSaveDisplayName}
              className="mb-6 bg-[#FFFDF9] border-[1.5px] border-[#18181B] paper-shadow p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[#E84A27]">
                  {hasNamedSelf
                    ? `UPDATE YOUR DISPLAY NAME • #${room.code}`
                    : `JOINING TABLE #${room.code} • NO SIGNUP`}
                </div>
                <p className="font-editorial text-2xl leading-tight text-[#18181B]">
                  What name should appear on the split receipt?
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <input
                  type="text"
                  maxLength={40}
                  placeholder="e.g., Budi, Sari, Raka"
                  value={draftDisplayName}
                  onChange={(e) => setDraftDisplayName(e.target.value)}
                  className="w-44 sm:w-52 px-3 py-2 bg-[#F6F3EB] border-[1.5px] border-[#18181B] text-sm font-semibold text-[#18181B] placeholder:text-[#18181B]/40 focus:outline-none focus:bg-white"
                />
                <button
                  type="submit"
                  className="px-3.5 py-2 bg-[#18181B] hover:bg-[#E84A27] text-[#F6F3EB] font-mono-tech text-xs font-bold uppercase tracking-wider border-[1.5px] border-[#18181B] transition-colors cursor-pointer"
                >
                  Save Name
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setHasNamedSelf(true);
                    setShowNameEditor(false);
                  }}
                  title="Dismiss"
                  className="px-2.5 py-2 bg-[#F6F3EB] hover:bg-[#18181B]/10 text-[#18181B] font-mono-tech text-xs font-bold border-[1.5px] border-[#18181B] cursor-pointer"
                >
                  ×
                </button>
              </div>
            </form>
          )}

          {/* Editorial Room Header Banner */}
          <div className="mb-7 pb-5 border-b-[1.5px] border-[#18181B] flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5 font-mono-tech text-xs font-bold uppercase tracking-wider text-[#E84A27] mb-1">
                <span>{room.occasion}</span>
                <span>•</span>
                <span>TARGET ~${room.targetBudget}</span>
                <span>•</span>
                <span>
                  {friends.length} {friends.length === 1 ? 'FRIEND' : 'FRIENDS'} IN ROOM
                </span>
              </div>
              <h1 className="font-editorial text-4xl sm:text-5xl md:text-6xl leading-none tracking-tight text-[#18181B]">
                {room.title}
              </h1>
            </div>

            {/* Filter Tabs styled like Folder Dividers */}
            <div className="flex flex-wrap items-center gap-1.5 font-mono-tech text-xs">
              {[
                { id: 'all', label: `ALL CARDS (${pitches.length})` },
                {
                  id: 'clean',
                  label: `IN CONTENTION (${pitches.filter((p) => !p.stamp).length})`,
                },
                {
                  id: 'stamped',
                  label: `VETOED (${pitches.filter((p) => p.stamp).length})`,
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`px-3 py-1.5 border-[1.5px] border-[#18181B] font-semibold transition-all cursor-pointer ${
                    filterMode === tab.id
                      ? 'bg-[#18181B] text-[#F6F3EB]'
                      : 'bg-[#FFFDF9] text-[#18181B] hover:bg-[#18181B]/10'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* ASYMMETRIC 2-COLUMN WORKSPACE: 65% Table / 35% Thermal Split Receipt */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* LEFT / MAIN AREA (8 cols ~ 66%): Typewriter Index Slot + Scrapbook Cards */}
            <div className="lg:col-span-8 space-y-7">
              <PitchForm onPinPitch={handlePinPitch} disabled={!connected} />

              {visiblePitches.length === 0 ? (
                <div className="bg-[#FFFDF9] border-[1.5px] border-dashed border-[#18181B]/45 p-8 text-center space-y-2">
                  <p className="font-editorial text-3xl text-[#18181B]">
                    {pitches.length === 0
                      ? 'The table is clear — pin the first gift card above.'
                      : 'No cards match this folder filter.'}
                  </p>
                  <p className="font-mono-tech text-xs text-[#18181B]/60">
                    {pitches.length === 0
                      ? 'Paste a product URL or type a gift idea above, then copy the #ROOM-CODE link to invite friends.'
                      : 'Switch filter tabs to view other cards on the table.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-1">
                  {visiblePitches.map((item) => (
                    <PitchCard
                      key={item.id}
                      item={item}
                      clientId={selfMemberId}
                      onToggleUpvote={handleToggleUpvote}
                      onToggleLock={handleToggleLock}
                      onToggleStamp={handleToggleStamp}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* RIGHT AREA (4 cols ~ 34%): STICKY THERMAL SPLIT RECEIPT */}
            <SplitReceipt
              room={room}
              clientId={selfMemberId}
              userName={userName}
              selectedGift={selectedGift}
              split={activeSplit}
              copiedReceipt={copiedReceipt}
              onToggleFriendIn={handleToggleFriendIn}
              onChangePledge={handleChangePledge}
              onRemoveContributor={handleRemoveContributor}
              onJoinContributor={handleJoinContributor}
              onCopySplitSummary={handleCopySplitSummary}
            />
          </div>

          {/* Mobile Quick-Jump Pill to Thermal Split Receipt */}
          <button
            type="button"
            onClick={() => {
              document
                .getElementById('split-receipt')
                ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="lg:hidden fixed bottom-4 left-4 z-30 px-3.5 py-2.5 bg-[#18181B] text-[#F6F3EB] border-[1.5px] border-[#18181B] paper-shadow-sm font-mono-tech text-xs font-bold uppercase tracking-wider flex items-center gap-2 cursor-pointer"
          >
            <span className="w-2 h-2 rounded-full bg-[#2F6F4E]" />
            <span>
              {(() => {
                if (!selectedGift) return 'RECEIPT ↓';
                const allCustom =
                  activeSplit.equalCount === 0 && activeSplit.customCount > 0;
                if (allCustom && activeSplit.uncoveredAmount > 0) {
                  return `RECEIPT • ${formatCurrency(activeSplit.uncoveredAmount)} LEFT ↓`;
                }
                if (allCustom) {
                  return 'RECEIPT • FUNDED ↓';
                }
                return `RECEIPT • ${formatCurrency(activeSplit.eachEqualOwes)}/EA ↓`;
              })()}
            </span>
          </button>
        </main>
      )}
    </div>
  );
}
