/** Runs each piece of work once the ones asked for before it are over, whether they failed or not. */
export const oneAtATime = () => {
  let last: Promise<unknown> = Promise.resolve();

  return <T>(work: () => Promise<T>): Promise<T> => {
    const mine = last.then(work, work);

    last = mine;

    return mine;
  };
};

/** The same for each key: work for one waits for no other's. */
export const oneAtATimeBy = () => {
  const last = new Map<string, Promise<unknown>>();

  return async <T>(key: string, work: () => Promise<T>): Promise<T> => {
    const mine = (last.get(key) ?? Promise.resolve()).then(work, work);

    last.set(key, mine);

    try {
      return await mine;
    } finally {
      if (last.get(key) === mine) last.delete(key);
    }
  };
};

/** Does `work` for each item, the next once the one before it is done; the first to fail ends it. */
export const inTurn = <T>(items: T[], work: (item: T) => Promise<unknown>) =>
  items.reduce<Promise<unknown>>((done, item) => done.then(() => work(item)), Promise.resolve());
