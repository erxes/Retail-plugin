import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vite-plus/test';
import { cappedFile } from '../cappedFile.ts';

describe('a log with a limit', () => {
  let folder = '';

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'capped-'));
  });

  afterEach(() => rmSync(folder, { recursive: true }));

  it('keeps the last lines in two files, however much is written', () => {
    const file = join(folder, 'logs', 'pos.log');
    const write = cappedFile(file, 100);
    const lines = Array.from({ length: 200 }, (_, index) => `line ${String(index)}\n`);

    for (const line of lines) write(line);

    const kept = readFileSync(`${file}.old`, 'utf8') + readFileSync(file, 'utf8');

    expect(readdirSync(join(folder, 'logs')).toSorted()).toEqual(['pos.log', 'pos.log.old']);
    expect(kept.length).toBeLessThanOrEqual(200);
    expect(kept.length).toBeGreaterThan(100);
    expect(lines.join('').endsWith(kept)).toBe(true);
  });

  it('goes on in the file an earlier start left', () => {
    const file = join(folder, 'pos.log');

    // 4 and 19 and 6 bytes: a Cyrillic letter takes two.
    for (const line of ['one\n', 'Хоёр: сагс\n', 'three\n', 'four\n']) cappedFile(file, 30)(line);

    expect(readFileSync(`${file}.old`, 'utf8')).toBe('one\nХоёр: сагс\nthree\n');
    expect(readFileSync(file, 'utf8')).toBe('four\n');
  });
});
