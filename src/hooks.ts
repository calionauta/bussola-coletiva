import { useEffect, useState } from 'react';
import { clearDraft, readDraft, writeDraft } from './drafts';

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



/** Texto de formulário que sobrevive a recarregar a mesma aba. */
export function useDraft(code: string, field: string) {
  const [value, setValue] = useState(() => readDraft(code, field));

  useEffect(() => {
    setValue(readDraft(code, field));
  }, [code, field]);

  function update(next: string) {
    setValue(next);
    writeDraft(code, field, next);
  }

  function clear() {
    setValue('');
    clearDraft(code, field);
  }

  return { value, setValue: update, clear };
}
