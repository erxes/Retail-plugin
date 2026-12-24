import { stored } from 'erxes-ui';
import { atom } from 'jotai';
import { z } from 'zod';
import { isTablet, type PaperWidth, type Printer, type TillApp } from '@/device/tillApp';

/** The app the till runs in, found before its pages draw; null in a browser. */
export const tillAppAtom = atom<TillApp | null>(null);

/** The hosts a device reaches only itself by. */
const OWN_HOST = /^(?:localhost|127(?:\.\d{1,3}){3}|\[::1\])$/u;

/**
 * Whether the page is on the till itself: in its app, or at an address only that device has. Opened
 * from another device of the store, it sells, but the till is not that one's to set up.
 */
export const onTillAtom = atom(
  (get) => get(tillAppAtom) !== null || OWN_HOST.test(window.location.hostname),
);

/** The version of the app ready to install, once there is a newer one. */
export const updateAtom = atom<string | null>(null);

/** The device's own way of printing: its default printer, or a tablet's print dialog. */
export const OWN_WAY = 'own';

const PrinterChoice: z.ZodType<Printer> = z.object({ id: z.string().min(1), name: z.string() });

/** What was picked to print on: a printer, or the device's own way; null until anyone picked. */
export const printerAtom = stored<Printer | typeof OWN_WAY | null>({
  key: 'printer',
  schema: z.union([PrinterChoice, z.literal(OWN_WAY)]).nullable(),
  initial: null,
});

/** A tablet has no printer of its own: the first print there asks which one to use. */
export const printerUnknownAtom = atom((get) => {
  const app = get(tillAppAtom);

  return app !== null && isTablet(app.platform) && get(printerAtom) === null;
});

/** The width of this device's paper, in millimetres. */
export const paperAtom = stored<PaperWidth>({
  key: 'paper',
  schema: z.union([z.literal(80), z.literal(58)]),
  initial: 80,
});
