import { afterAll, beforeAll, beforeEach } from 'vite-plus/test';
import { config } from '#/config.ts';
import { db, openDatabase } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { poses } from '#/db/schema.ts';
import { useDevice } from '#/device.ts';
import { logger } from '#/logger.ts';
import { nodeDevice } from '#/nodeDevice.ts';
import { resetRetailApi, startRetailApi } from './retailApi.ts';

/** The app version the tests' hub says it is. */
export const VERSION = '1.2.3';

/**
 * Starts the hub on Node and the stand-in for retail for a test file, and before each test empties
 * both. The hub has no rounds of its own here: a test pushes and pulls when it means to. Returns
 * the stand-in, for a test that takes retail out of reach.
 */
export const startSuite = () => {
  const server = startRetailApi();
  const device = nodeDevice({ file: config.dataFile, model: 'Test till', version: VERSION });

  beforeAll(async () => {
    logger.level = config.logLevel;
    useDevice(device);
    await openDatabase();
    await runMigrations();
  });

  beforeEach(async () => {
    resetRetailApi();
    await db.delete(poses);
  });

  afterAll(() => {
    server.close();
    device.close();
  });

  return server;
};
