import { useCallback, useEffect, useState } from 'react';
import LandingDossier from './components/LandingDossier.jsx';
import Masthead from './components/Masthead.jsx';
import NameBar from './components/NameBar.jsx';
import { RoomLoading, RoomNotFound } from './components/RoomStatus.jsx';
import RoomView from './components/RoomView.jsx';
import { useCopy } from './hooks/useCopy.js';
import { useNotice } from './hooks/useNotice.js';
import { useRoomSocket } from './hooks/useRoomSocket.js';
import { useRoute } from './hooks/useRoute.js';
import { createRoom } from './utils/api.js';
import {
  getOrCreateClientId,
  loadLastRoom,
  loadUserName,
  saveLastRoom,
  saveUserName,
} from './utils/session.js';

const DEFAULT_TITLE = 'gifty. — Collaborative Group Gifting Table';
const LANDING_TICKER =
  'Zero-signup collaborative gift rooms • Pin cards, stamp out clutter, split live';

export default function App() {
  const { route, navigate } = useRoute();
  const { notice, showNotice, clearNotice } = useNotice();
  const { copied: copiedInvite, copy: copyInvite } = useCopy();

  const [clientId] = useState(getOrCreateClientId);
  const [userName, setUserName] = useState(() => loadUserName() || 'You');
  const [nameBarMode, setNameBarMode] = useState(() =>
    loadUserName() ? 'hidden' : 'join'
  ); // 'hidden' | 'join' | 'edit'
  const [lastRoom, setLastRoom] = useState(loadLastRoom);

  const handleInitialSync = useCallback(({ room: synced }, send) => {
    const visited = { code: synced.code, title: synced.title };
    setLastRoom(visited);
    saveLastRoom(visited);

    const isFreshDemo = new URLSearchParams(window.location.search).get('demo') === '1';
    if (isFreshDemo && synced.isDemo) {
      send('TRIGGER_DEMO_BOTS');
      window.history.replaceState({}, '', `/room/${synced.code}`);
    }
  }, []);

  const handleSocketError = useCallback(
    (message) => showNotice(`Notice: ${message}`, 3200),
    [showNotice]
  );

  const {
    room,
    selfMemberId,
    clientsOnline,
    connected,
    connectionStatus,
    roomError,
    sendEvent,
  } = useRoomSocket({
    roomCode: route.roomCode,
    userName,
    clientId,
    onInitialSync: handleInitialSync,
    onSocketError: handleSocketError,
  });

  const roomTitle = room?.title;
  useEffect(() => {
    document.title = roomTitle ? `${roomTitle} — gifty.` : DEFAULT_TITLE;
  }, [roomTitle]);

  // Fresh activity from the table takes over from any local notice
  const roomTicker = room?.tickerLog;
  useEffect(() => {
    if (roomTicker) clearNotice();
  }, [roomTicker, clearNotice]);

  const handleSend = useCallback(
    (type, payload) => {
      const sent = sendEvent(type, payload);
      if (!sent) {
        showNotice('Notice: You are offline, so that change was not saved. Reconnecting...', 3200);
      }
      return sent;
    },
    [sendEvent, showNotice]
  );

  const handleCreateRoom = async ({ hostName, ...details }) => {
    setUserName(hostName);
    saveUserName(hostName);
    setNameBarMode('hidden');
    const created = await createRoom({ ...details, hostName, clientId });
    navigate(`/room/${created.code}`);
  };

  const handleTryDemoRoom = async () => {
    setNameBarMode('hidden');
    const created = await createRoom({ hostName: userName, clientId, seedDemo: true });
    navigate(`/room/${created.code}?demo=1`);
  };

  const handleCopyInvite = async () => {
    const inviteUrl = `${window.location.origin}/room/${route.roomCode}`;
    const succeeded = await copyInvite(inviteUrl);
    showNotice(
      succeeded
        ? `Copied invite link for #${route.roomCode}`
        : `Could not copy automatically. Share this link: ${inviteUrl}`,
      succeeded ? undefined : 8000
    );
  };

  const handleSaveName = (name) => {
    if (!handleSend('UPDATE_NAME', { name })) return;
    setUserName(name);
    saveUserName(name);
    setNameBarMode('hidden');
    showNotice(`Joined table as ${name}`);
  };

  const isRoomScreen = route.screen === 'room';
  const returnToTable = () => navigate(`/room/${lastRoom.code}`);
  const ticker =
    notice ||
    (isRoomScreen
      ? roomTicker || `Connecting to room #${route.roomCode}...`
      : LANDING_TICKER);

  let screen;
  if (!isRoomScreen) {
    screen = (
      <LandingDossier
        lastRoom={lastRoom}
        onCreateRoom={handleCreateRoom}
        onTryDemoRoom={handleTryDemoRoom}
        onReturnToTable={returnToTable}
      />
    );
  } else if (roomError) {
    screen = <RoomNotFound roomCode={route.roomCode} onNavigate={navigate} />;
  } else if (!room) {
    screen = <RoomLoading roomCode={route.roomCode} />;
  } else {
    screen = (
      <RoomView
        key={room.code}
        room={room}
        selfMemberId={selfMemberId}
        userName={userName}
        connected={connected}
        onSend={handleSend}
        onNotice={showNotice}
      >
        {nameBarMode !== 'hidden' && (
          <NameBar
            key={nameBarMode}
            roomCode={room.code}
            isEditing={nameBarMode === 'edit'}
            initialName={userName === 'You' ? '' : userName}
            onSave={handleSaveName}
            onDismiss={() => setNameBarMode('hidden')}
          />
        )}
      </RoomView>
    );
  }

  return (
    <div className="min-h-screen text-ink selection:bg-vermilion selection:text-white">
      <Masthead
        screen={route.screen}
        roomCode={route.roomCode}
        room={room}
        userName={userName}
        hasLastRoom={Boolean(lastRoom)}
        connectionStatus={connectionStatus}
        clientsOnline={clientsOnline}
        ticker={ticker}
        copiedInvite={copiedInvite}
        onBrandClick={() => isRoomScreen && navigate('/')}
        onCopyInvite={handleCopyInvite}
        onEditNameClick={() =>
          setNameBarMode((mode) => (mode === 'edit' ? 'hidden' : 'edit'))
        }
        onSimulateLiveFriend={() => handleSend('TRIGGER_DEMO_BOTS')}
        onToggleView={() => (isRoomScreen ? navigate('/') : returnToTable())}
      />
      {screen}
    </div>
  );
}
