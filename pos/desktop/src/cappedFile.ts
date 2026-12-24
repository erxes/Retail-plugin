import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs';
import { dirname } from 'node:path';

/** What a log grows to before it starts anew. */
const LIMIT = 5_000_000;

const sizeOf = (file: string) => statSync(file, { throwIfNoEntry: false })?.size ?? 0;

/**
 * Appends to `file`. Once it is full it becomes `<file>.old` and a new one starts, so the two never
 * take more than twice the limit.
 */
export const cappedFile = (file: string, limit = LIMIT) => {
  mkdirSync(dirname(file), { recursive: true });

  let size = sizeOf(file);

  return (text: string) => {
    const bytes = Buffer.byteLength(text);

    if (size > 0 && size + bytes > limit) {
      renameSync(file, `${file}.old`);
      size = 0;
    }

    appendFileSync(file, text);
    size += bytes;
  };
};
