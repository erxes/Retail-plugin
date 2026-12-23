import { existsSync } from 'node:fs';

// Development reads the repo's .env when there is one, the shell's values winning. Loaded here,
// not with --env-file: in watch mode that flag makes node watch the env file's folder, the repo
// root, so the API restarted on every change there, such as the POS hub writing pos/server/pos.db
// each minute.
if (existsSync('../.env')) process.loadEnvFile('../.env');
