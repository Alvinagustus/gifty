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

export function useRoomSocket({
  roomCode,
  userName,
  clientId,
  onInitialSync,
  onSocketError,
} = {}) {
  const [room, setRoom] = useState(null);
  const [split, setSplit] = useState(null);
  const [selfMemberId, setSelfMemberId] = useState('');
  const [clientsOnline, setClientsOnline] = useState(0);
  const [connected, setConnected] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState('idle');
  const [roomError, setRoomError] = useState(null);
  const [reconnectCount, setReconnectCount] = useState(0);

  const wsRef = useRef(null);
  const backoffRef = useRef(INITIAL_BACKOFF_MS);
  const reconnectTimerRef = useRef(null);
  const initialSyncDoneRef = useRef(false);
  const onInitialSyncRef = useRef(onInitialSync);
  const onSocketErrorRef = useRef(onSocketError);
  const userNameRef = useRef(userName);

  useEffect(() => {
    userNameRef.current = userName;
  }, [userName]);

  useEffect(() => {
    onInitialSyncRef.current = onInitialSync;
  }, [onInitialSync]);

  useEffect(() => {
    onSocketErrorRef.current = onSocketError;
  }, [onSocketError]);

  const sendEvent = useCallback((type, payload = {}) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
      return true;
    }
    return false;
  }, []);

  useEffect(() => {
    if (!roomCode) {
      setRoom(null);
      setSplit(null);
      setSelfMemberId('');
      setConnected(false);
      setConnectionStatus('idle');
      setRoomError(null);
      return undefined;
    }

    let disposed = false;
    backoffRef.current = INITIAL_BACKOFF_MS;
    initialSyncDoneRef.current = false;
    setRoomError(null);
    setConnectionStatus('connecting');

    const connect = () => {
      if (disposed) return;

      const wsUrl = buildRoomWsUrl(window.location, {
        roomCode,
        userName: userNameRef.current,
        clientId,
      });

      let ws;
      try {
        ws = new WebSocket(wsUrl);
      } catch (err) {
        if (!disposed) {
          setConnectionStatus('reconnecting');
          const plan = getReconnectDelay(1006, backoffRef.current);
          const delay = typeof plan === 'number' ? plan : plan?.delayMs ?? INITIAL_BACKOFF_MS;
          if (plan && typeof plan === 'object') {
            backoffRef.current = plan.nextBackoffMs;
          }
          reconnectTimerRef.current = setTimeout(connect, delay);
        }
        return;
      }

      wsRef.current = ws;

      ws.onopen = () => {
        if (disposed) {
          ws.close(1000, 'Client unmounted');
          return;
        }
        backoffRef.current = INITIAL_BACKOFF_MS;
        setConnected(true);
        setConnectionStatus('connected');
        setRoomError(null);
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        let msg;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        const { type, payload } = msg || {};

        if (type === 'SYNC_STATE' && payload?.room) {
          setRoom(payload.room);
          setSplit(payload.split || null);
          if (typeof payload.selfMemberId === 'string' && payload.selfMemberId) {
            setSelfMemberId(payload.selfMemberId);
          }
          if (typeof payload.clientsOnline === 'number') {
            setClientsOnline(payload.clientsOnline);
          }
          if (!initialSyncDoneRef.current) {
            initialSyncDoneRef.current = true;
            onInitialSyncRef.current?.(payload, (evtType, evtPayload) => {
              if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ type: evtType, payload: evtPayload }));
                return true;
              }
              return false;
            });
          }
        } else if (type === 'PRESENCE_UPDATE' && payload) {
          if (typeof payload.clientsOnline === 'number') {
            setClientsOnline(payload.clientsOnline);
          }
          setRoom((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              friends: Array.isArray(payload.friends) ? payload.friends : prev.friends,
              tickerLog: payload.tickerLog || prev.tickerLog,
            };
          });
        } else if (type === 'ERROR') {
          const message = payload?.message || 'Socket error';
          if (message.toLowerCase().includes('room not found')) {
            setRoomError(message);
          }
          onSocketErrorRef.current?.(message);
        }
      };

      ws.onclose = (event) => {
        if (wsRef.current === ws) {
          wsRef.current = null;
        }
        if (disposed) return;

        setConnected(false);
        const plan = getReconnectDelay(event.code, backoffRef.current);
        if (plan === null) {
          setConnectionStatus('error');
          setRoomError((prev) => prev || 'Room not found');
          return;
        }

        const delayMs = typeof plan === 'number' ? plan : plan.delayMs;
        if (plan && typeof plan === 'object') {
          backoffRef.current = plan.nextBackoffMs;
        }

        setConnectionStatus('reconnecting');
        setReconnectCount((c) => c + 1);
        reconnectTimerRef.current = setTimeout(connect, delayMs);
      };

      ws.onerror = () => {
        // Close handler manages state transitions and reconnect backoff.
      };
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current);
        reconnectTimerRef.current = null;
      }
      if (wsRef.current) {
        try {
          wsRef.current.close(1000, 'Client unmounted');
        } catch {
          // Ignore close errors during unmount
        }
        wsRef.current = null;
      }
      setConnected(false);
    };
  }, [roomCode, clientId]);

  return {
    room,
    setRoom,
    split,
    selfMemberId,
    clientsOnline,
    connected,
    connectionStatus,
    roomError,
    reconnectCount,
    sendEvent,
  };
}
