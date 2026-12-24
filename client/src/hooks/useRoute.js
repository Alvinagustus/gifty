import { useCallback, useEffect, useState } from 'react';

export function parseRoute(pathname) {
  const match = String(pathname || '').match(/^\/room\/([A-Za-z0-9-]+)\/?$/);
  return match
    ? { screen: 'room', roomCode: match[1].toUpperCase() }
    : { screen: 'landing', roomCode: null };
}

export function useRoute() {
  const [route, setRoute] = useState(() => parseRoute(window.location.pathname));

  useEffect(() => {
    const handlePopState = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((path) => {
    window.history.pushState({}, '', path);
    setRoute(parseRoute(window.location.pathname));
    window.scrollTo(0, 0);
  }, []);

  return { route, navigate };
}
