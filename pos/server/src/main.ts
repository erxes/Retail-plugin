import { config } from '#/config.ts';
import { sqlite } from '#/db/client.ts';
import { runMigrations } from '#/db/migrate.ts';
import { logger } from '#/logger.ts';
import { createApp } from '#/server.ts';
import { startSync } from '#/sync/sync.ts';

const start = async () => {
  await runMigrations();

  const server = createApp().listen(config.port, () => {
    logger.info({ port: config.port }, 'POS hub is up');
  });

  const stopSync = startSync();

  const stop = () => {
    stopSync();
    server.close(() => {
      sqlite.close();
    });
    // The screens' live streams never end on their own; close would wait for them forever.
    server.closeAllConnections();
  };

  process.once('SIGTERM', stop);

  process.once('SIGINT', stop);
};

start().catch((error: unknown) => {
  logger.fatal({ err: error }, 'failed to start');
  process.exit(1);
});
