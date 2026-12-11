import { useEffect, useState } from 'react';
import { clearDraft, readDraft, writeDraft } from './drafts';

/** Segundos que faltam para um prazo (sino ou avanço). Zero quando não há contagem. */
export function useCountdown(endsAt: number | null | undefined): number {
  const [remaining, setRemaining] = useState(0);
  useEffect(() => {
    if (!endsAt) {
      setRemaining(0);
      return;
    }
    const tick = () => setRemaining(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 500);
    return () => window.clearInterval(timer);
  }, [endsAt]);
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
