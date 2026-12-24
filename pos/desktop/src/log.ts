import { cappedFile } from './cappedFile.ts';
import { config } from './config.ts';

// One log for the app and its hub, a JSON line each as pino writes them, for whoever helps a shop.

const write = cappedFile(config.logFile);

/** Writes to the log. A full disk must not stop the till, so what can't be written goes to stderr. */
export const writeLog = (text: string) => {
  try {
    write(text);
  } catch (error) {
    process.stderr.write(`${String(error)}\n${text}`);
  }
};

const LEVELS = { info: 30, warn: 40, error: 50 };

/** An error's own fields: JSON leaves them out. */
const plain = (_key: string, value: unknown) =>
  value instanceof Error
    ? { type: value.name, message: value.message, stack: value.stack, cause: value.cause }
    : value;

const line =
  (level: keyof typeof LEVELS) =>
  (msg: string, facts: Record<string, unknown> = {}) => {
    const entry = { level: LEVELS[level], time: Date.now(), name: 'pos-app', ...facts, msg };

    writeLog(`${JSON.stringify(entry, plain)}\n`);
  };

export const log = { info: line('info'), warn: line('warn'), error: line('error') };
