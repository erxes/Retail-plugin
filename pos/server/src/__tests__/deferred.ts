const notYet = (): void => undefined;

/**
 * A promise the test settles itself. The hub also runs in old Android WebViews, so its tsconfig
 * holds it, tests too, to ES2023: no `Promise.withResolvers`.
 */
export const deferred = () => {
  let resolve = notYet;

  const promise = new Promise<void>((settle) => {
    resolve = settle;
  });

  return { promise, resolve };
};
