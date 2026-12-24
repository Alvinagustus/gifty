import { useCallback, useEffect, useRef, useState } from 'react';

export const INITIAL_BACKOFF_MS = 500;
export const MAX_BACKOFF_MS = 10000;

/**
 * Pure reconnect delay calculator (DOM-free for Node unit testing).
 * - Returns 0 on close code 1012 ("Server restarting") for immediate zero-delay reconnect.
 * - Returns null on close code 4004 (room not found — fatal, do not spin-reconnect).
 * - Otherwise returns { delayMs, nextBackoffMs } with exponential backoff capped at 10000ms.
 */
export function getReconnectDelay(closeCode, currentBackoffMs = INITIAL_BACKOFF_MS) {
  if (closeCode === 1012) {
    return 0;
  }
  if (closeCode === 4004) {
    return null;
  }
  const base =
    Number.isFinite(currentBackoffMs) && currentBackoffMs > 0
      ? currentBackoffMs
      : INITIAL_BACKOFF_MS;
  const delayMs = Math.min(base, MAX_BACKOFF_MS);
  const nextBackoffMs = Math.min(delayMs * 2, MAX_BACKOFF_MS);
  return { delayMs, nextBackoffMs };
}

/**
 * Pure WebSocket URL builder (DOM-free for Node unit testing).
 * Uses wss: on https: origins and ws: otherwise, targeting relative /ws.
 */
export function buildRoomWsUrl(
  locationLike,
  { roomCode, userName = 'You', clientId = '' } = {}
) {
  const protocol = locationLike?.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = locationLike?.host || '';
  const params = new URLSearchParams();
  params.set('room', String(roomCode || '').trim().toUpperCase());
  params.set('name', String(userName || 'You'));
  params.set('clientId', String(clientId || ''));
  return `${protocol}//${host}/ws?${params.toString()}`;
}

const IDLE_SESSION = {
  roomCode: null,
  room: null,
  selfMemberId: '',
  clientsOnline: 0,
  connectionStatus: 'idle',
  roomError: null,
};

function startSession(roomCode) {
  return { ...IDLE_SESSION, roomCode, connectionStatus: roomCode ? 'connecting' : 'idle' };
}

/** Folds a server message into the session. */
function applyServerMessage(session, { type, payload }) {
  if (type === 'SYNC_STATE' && payload?.room) {
    return {
      ...session,
      room: payload.room,
      selfMemberId: payload.selfMemberId || session.selfMemberId,
      clientsOnline: payload.clientsOnline ?? session.clientsOnline,
    };
  }
  if (type === 'PRESENCE_UPDATE' && payload && session.room) {
    return {
      ...session,
      clientsOnline: payload.clientsOnline ?? session.clientsOnline,
      room: {
        ...session.room,
        friends: payload.friends ?? session.room.friends,
        tickerLog: payload.tickerLog || session.room.tickerLog,
      },
    };
  }
  return session;
}

export function useRoomSocket({
  roomCode,
  userName,
  clientId,
  onInitialSync,
  onSocketError,
} = {}) {
  const [session, setSession] = useState(IDLE_SESSION);
  const wsRef = useRef(null);
  const latestRef = useRef({ userName, onInitialSync, onSocketError });

  useEffect(() => {
    latestRef.current = { userName, onInitialSync, onSocketError };
  }, [userName, onInitialSync, onSocketError]);

  const sendEvent = useCallback((type, payload = {}) => {
    const ws = wsRef.current;
    if (ws?.readyState !== WebSocket.OPEN) return false;
    ws.send(JSON.stringify({ type, payload }));
    return true;
  }, []);

  useEffect(() => {
    if (!roomCode) return undefined;

    let disposed = false;
    let backoffMs = INITIAL_BACKOFF_MS;
    let hasSynced = false;
    let reconnectTimer = null;

    const updateSession = (update) => {
      setSession((prev) => update(prev.roomCode === roomCode ? prev : startSession(roomCode)));
    };

    const connect = () => {
      const ws = new WebSocket(
        buildRoomWsUrl(window.location, {
          roomCode,
          userName: latestRef.current.userName,
          clientId,
        })
      );
      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close(1000, 'Client unmounted');
          return;
        }
        updateSession((s) => ({ ...s, connectionStatus: 'connected', roomError: null }));
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }
        if (msg?.type === 'ERROR') {
          latestRef.current.onSocketError?.(msg.payload?.message || 'Socket error');
          return;
        }
        updateSession((s) => applyServerMessage(s, msg || {}));

        if (msg?.type === 'SYNC_STATE') {
          // Only a synced room proves the server is healthy; it can accept and then drop us
          backoffMs = INITIAL_BACKOFF_MS;
          if (!hasSynced) {
            hasSynced = true;
            latestRef.current.onInitialSync?.(msg.payload, sendEvent);
          }
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current === ws) wsRef.current = null;
        if (disposed) return;

        const plan = getReconnectDelay(event.code, backoffMs);
        if (plan === null) {
          updateSession((s) => ({
            ...s,
            connectionStatus: 'error',
            roomError: 'Room not found',
          }));
          return;
        }
        if (plan) backoffMs = plan.nextBackoffMs;
        updateSession((s) => ({ ...s, connectionStatus: 'reconnecting' }));
        reconnectTimer = setTimeout(connect, plan ? plan.delayMs : 0);
      };
    };

    connect();

    return () => {
      disposed = true;
      clearTimeout(reconnectTimer);
      // Closing a socket that is still connecting logs a browser error; onopen closes it instead
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.close(1000, 'Client unmounted');
      }
      wsRef.current = null;
      setSession(IDLE_SESSION);
    };
  }, [roomCode, clientId, sendEvent]);

  // Until the first message for a new room arrives, never show the previous room's data
  const current = session.roomCode === (roomCode || null) ? session : startSession(roomCode);

  return {
    room: current.room,
    selfMemberId: current.selfMemberId,
    clientsOnline: current.clientsOnline,
    connected: current.connectionStatus === 'connected',
    connectionStatus: current.connectionStatus,
    roomError: current.roomError,
    sendEvent,
  };
}
