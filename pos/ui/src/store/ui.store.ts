import { atom } from 'jotai';
import { atomWithStorage } from 'jotai/utils';

/** The product search and the category picked. */
export const searchAtom = atom('');
export const activeCategoryAtom = atom<string | null>(null);

/** Only products with stock left, when the till shows stock. */
export const toggleRemainderAtom = atom(false);

/** The payment dialog over the till, and the payment type being taken in it. */
export const checkoutDialogOpenAtom = atom(false);
export const currentPaymentTypeAtom = atom<string | null>(null);

/** The scroll bars' width on this device, in pixels; past 8 they always show, for touch screens. */
export const scrollWidthAtom = atomWithStorage('scrollWidth', 8);

/** This device's Golomt terminal: its id, and its port when it isn't the terminal's usual one. */
export const golomtIdAtom = atomWithStorage('golomtId', '');
export const golomtPortNoAtom = atomWithStorage('golomtPortNo', '');
