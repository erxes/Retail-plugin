import { PRINT_PROBLEMS, type PrintJob, type Printer, type Sharing } from '@retail/pos-ui/till-app';
import { z } from 'zod';

// What the till's page and the app say to each other over Electron's messages: `preload.ts` on the
// page's side, `till.ts` on the app's. The till itself knows `TillApp` alone.

/** The channel of each call the page makes. */
export const CALL = {
  print: 'till:print',
  printers: 'till:printers',
  installUpdate: 'till:install-update',
  readSharing: 'till:read-sharing',
  changeSharing: 'till:change-sharing',
} as const;

/** What the app tells the page of: the link it was opened with, and an update ready to install. */
export const News = z.enum(['till:setup-link', 'till:update']);

export type News = z.infer<typeof News>;

/** The page says here whether it listens to a piece of news. */
export const LISTENS = 'till:listens';

export const PrintCall = z.object({
  printer: z.string().min(1).nullable(),
  paper: z.union([z.literal(80), z.literal(58)]),
}) satisfies z.ZodType<PrintJob>;

export const PrintAnswer = z.enum(PRINT_PROBLEMS).nullable();

export const PrintersAnswer = z.array(
  z.object({ id: z.string(), name: z.string() }),
) satisfies z.ZodType<Printer[]>;

export const SharingAnswer = z.object({
  on: z.boolean(),
  addresses: z.array(z.string()),
}) satisfies z.ZodType<Sharing>;
