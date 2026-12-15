import { useRef, useState } from 'react';
import { onError } from '@/lib/onError';

const DELAY = 700;

export type AutosaveState = 'idle' | 'saving' | 'saved';

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const useAutosave = (save: () => Promise<void>) => {
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const chain = useRef<Promise<void> | null>(null);
  const [state, setState] = useState<AutosaveState>('idle');

  const saveNow = () => {
    clearTimeout(timer.current);
    timer.current = undefined;

    const next = (chain.current ?? Promise.resolve()).catch(() => undefined).then(save);

    chain.current = next;

    return next;
  };

  const schedule = () => {
    clearTimeout(timer.current);

    timer.current = setTimeout(() => {
      setState('saving');
      saveNow().then(
        () => setState('saved'),
        (error: unknown) => {
          setState('idle');
          onError(messageOf(error));
        },
      );
    }, DELAY);
  };

  const flush = () =>
    timer.current === undefined
      ? (chain.current ?? Promise.resolve()).catch(() => undefined)
      : saveNow();

  return { state, schedule, saveNow, flush };
};
