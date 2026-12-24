/**
 * What is the device's own, whoever signs in on it: how it prints, its screen, its card terminal and
 * the erxes it was connected to.
 */
const OF_DEVICE = ['printer', 'paper', 'scrollWidth', 'golomtId', 'golomtPortNo', 'erxesAddress'];

/** Forgets the session, the picked POS, the cart and the rest, and starts over with the device's own. */
export const clearSession = () => {
  const { localStorage, sessionStorage, location } = globalThis;
  const kept = OF_DEVICE.map((key) => [key, localStorage.getItem(key)] as const);

  localStorage.clear();
  sessionStorage.clear();

  for (const [key, value] of kept) if (value !== null) localStorage.setItem(key, value);

  location.reload();
};
