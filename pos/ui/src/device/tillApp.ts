import type { HubStart } from '@retail/pos-server/worker/messages';

// What the till runs in: the Windows app (pos/desktop), the Android or iPad one (pos/mobile), or a
// browser on another device, which has none of this.

type Platform = HubStart['platform'];

/** What a tablet's app runs on. Its hub is in a web worker of the page, and it has no printer of its own. */
export type Tablet = Extract<Platform, 'android' | 'ios'>;

export const isTablet = (platform: string): platform is Tablet =>
  platform === 'android' || platform === 'ios';

export interface Printer {
  /** The app's own name for it: a Windows printer's, or `bt:`, `usb:`, `tcp:` and its address. */
  id: string;
  name: string;
}

/** The paper's width in millimetres. */
export type PaperWidth = 80 | 58;

export interface PrintJob {
  /** `Printer.id`; null: the device's own way, its default printer or its print dialog. */
  printer: string | null;
  paper: PaperWidth;
}

/** Why nothing was printed: the till says it in the cashier's words. */
export const PRINT_PROBLEMS = ['no-printer', 'no-permission', 'unreachable', 'failed'] as const;

export type PrintProblem = (typeof PRINT_PROBLEMS)[number];

/** A newer version of the app than the one that runs. */
export interface Updates {
  /** Hears the version of one ready to install, also one found before this. */
  onReady: (listener: (version: string) => void) => () => void;
  install: () => Promise<void>;
}

/** Whether other devices in the store may open this till in a browser, and at which addresses. */
export interface Sharing {
  on: boolean;
  addresses: string[];
}

export interface TillApp {
  platform: Platform;
  version: string;
  /** Prints the page's print view; answers with what went wrong, or null. */
  print: (job: PrintJob) => Promise<PrintProblem | null>;
  /** The printers the device knows now. */
  printers: () => Promise<Printer[]>;
  /** Hears the setup link the app is opened with, also one it was opened with before this. */
  onSetupLink: (listener: (link: string) => void) => () => void;
  /** Only where the app looks for them itself: an iPad gets its apps from the App Store. */
  updates?: Updates;
  /** Only where a hub can answer other devices: not on a tablet. */
  sharing?: {
    read: () => Promise<Sharing>;
    change: (on: boolean) => Promise<Sharing>;
  };
}
