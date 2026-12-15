import { useEffect, useEffectEvent } from 'react';

/** Runs `action` when the cashier presses `key` (`F9`, `F10`) anywhere in the till. */
export const useHotkey = (key: string, action: () => void) => {
  const run = useEffectEvent(action);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== key) return;

      event.preventDefault();
      run();
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [key]);
};
