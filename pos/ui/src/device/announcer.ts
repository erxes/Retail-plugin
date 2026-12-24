/** Tells its listeners what is said, and one that comes later what was said last. */
export const announcer = () => {
  const listeners = new Set<(words: string) => void>();
  let last: string | undefined;

  return {
    last: () => last,
    say: (words: string) => {
      last = words;

      for (const listener of listeners) listener(words);
    },
    listen: (listener: (words: string) => void) => {
      listeners.add(listener);

      if (last !== undefined) listener(last);

      return () => {
        listeners.delete(listener);
      };
    },
  };
};
