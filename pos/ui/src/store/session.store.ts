import { atomWithStorage } from 'jotai/utils';

/** The signed-in cashier's session token on this device; the hub keeps its hash. */
export const sessionTokenAtom = atomWithStorage<string | null>('posSessionToken', null);

/** The POS this device sells for, picked at sign-in. */
export const posIdAtom = atomWithStorage<string | null>('posId', null);
