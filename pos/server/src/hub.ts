import { openDatabase } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { startSync } from '#/sync/rounds.ts';

/**
 * Starts the hub on the device it was given (`useDevice`): its database opened and migrated, then
 * each POS kept in step with its retail. Answers with what stops that.
 */
export const startHub = async () => {
  await openDatabase();
  await runMigrations();

  return startSync();
};
