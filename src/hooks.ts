import { useEffect, useState } from 'react';

/** Segundos que faltam para o sino fechar. Zero quando não há contagem. */
export function useBellCountdown(bellEndsAt: number | null): number {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!bellEndsAt) {
      setRemaining(0);
      return;
    }
    const tick = () => setRemaining(Math.max(0, Math.ceil((bellEndsAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [bellEndsAt]);
  return remaining;
}
