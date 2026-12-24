import { useCallback, useEffect, useRef, useState } from 'react';

/** A short local message that temporarily replaces the live ticker text. */
export function useNotice() {
  const [notice, setNotice] = useState('');
  const timerRef = useRef(null);

  const clearNotice = useCallback(() => {
    clearTimeout(timerRef.current);
    setNotice('');
  }, []);

  const showNotice = useCallback((message, durationMs = 2400) => {
    clearTimeout(timerRef.current);
    setNotice(message);
    timerRef.current = setTimeout(() => setNotice(''), durationMs);
  }, []);

  useEffect(() => () => clearTimeout(timerRef.current), []);

  return { notice, showNotice, clearNotice };
}
