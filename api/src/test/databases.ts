import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { Client } from 'pg';

const adminUrl = process.env.DATA_TEST_URL;

if (!adminUrl) {
  throw new Error(
    'Set DATA_TEST_URL to a Postgres superuser, e.g. postgres://postgres:postgres@127.0.0.1:5432/postgres',
  );
}

/** Owns every test database, without BYPASSRLS, so row-level security is as real as in erxes. */
const ROLE = 'retail_test';

const CORE_FUNCTIONS = ['./core-functions.sql', './core-calls.sql', './core-jobs.sql']
  .map((file) => readFileSync(new URL(file, import.meta.url), 'utf8'))
  .join('\n');

const urlOf = (name: string, role?: string) => {
  const url = new URL(adminUrl);

  url.pathname = `/${name}`;

  if (role) {
    url.username = role;
    url.password = role;
  }

  return url.toString();
};

const run = async (url: string, statement: string) => {
  const client = new Client({ connectionString: url });

  await client.connect();

  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
};

/**
 * A new database the tests' role owns, with the core functions migrations call: its address as
 * that role, and how to drop it.
 */
export const makeDatabase = async () => {
  const name = `retail_test_${randomBytes(4).toString('hex')}`;

  await run(
    adminUrl,
    `DO $$ BEGIN CREATE ROLE ${ROLE} LOGIN NOBYPASSRLS PASSWORD '${ROLE}';
     EXCEPTION WHEN duplicate_object OR unique_violation THEN NULL; END $$`,
  );
  await run(adminUrl, `CREATE DATABASE ${name} OWNER ${ROLE}`);
  await run(urlOf(name), CORE_FUNCTIONS);

  return {
    url: urlOf(name, ROLE),
    drop: () => run(adminUrl, `DROP DATABASE IF EXISTS ${name} WITH (FORCE)`),
  };
};
