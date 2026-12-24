/**
 * One piece of news for the till's page: told once the page listens, kept until then. News that is
 * told `once` is forgotten then; other news is told again to each page and each listener.
 */
export const createNews = (tell: (value: string) => void, { once }: { once: boolean }) => {
  let value: string | null = null;
  let listens = false;

  const pass = () => {
    if (!listens || value === null) return;

    tell(value);

    if (once) value = null;
  };

  return {
    set: (next: string) => {
      value = next;
      pass();
    },
    /** The page starts to listen, or stops: also when it is left for another. */
    listen: (on: boolean) => {
      listens = on;
      pass();
    },
  };
};

export type NewsItem = ReturnType<typeof createNews>;
