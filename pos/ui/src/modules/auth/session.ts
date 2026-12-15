/** Forgets everything the device keeps (session, picked POS, cart) and starts over. */
export const clearSession = () => {
  globalThis.localStorage.clear();
  globalThis.sessionStorage.clear();
  globalThis.location.reload();
};
