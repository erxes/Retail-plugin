import { stored } from 'erxes-ui';
import { atom } from 'jotai';
import { z } from 'zod';
import type { Setup } from '@/modules/auth/setupLink';

const Kept: z.ZodType<Setup> = z.object({ url: z.string(), code: z.string() });

/** What the app was opened with to set a till up, until it is used or put away; a reload keeps it. */
export const setupAtom = stored<Setup | null>({
  key: 'setup',
  schema: Kept.nullable(),
  initial: null,
  session: true,
});

/** What the till asks a link or code for over its page: one more POS, or its own POS again. */
export const connectAskAtom = atom<'add' | 'again' | null>(null);

/** The erxes this device was last connected to, so a code alone is enough the next time. */
export const erxesAddressAtom = stored({ key: 'erxesAddress', schema: z.string(), initial: '' });
