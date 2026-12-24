import { execFileSync } from 'node:child_process';
import {
  cpSync,
  globSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join, relative, resolve } from 'node:path';

// Generates the migrations anew from each schema and fails when a file differs from the one kept:
// the API's, and the POS hub's with the one file it reads them from.

const root = resolve(import.meta.dirname, '..');
const scratch = join(root, '.scratch');

/** The packages with a schema, and what each runs over its migrations after drizzle-kit. */
const PACKAGES = [{ name: 'api' }, { name: 'pos/server', after: 'src/db/writeMigrations.ts' }];

mkdirSync(scratch, { recursive: true });

const dir = mkdtempSync(join(scratch, 'generated-'));

/** Generates a package's migrations again, on a copy, and names the files that came out different. */
const driftOf = ({ name, after }: (typeof PACKAGES)[number]) => {
  const cwd = join(root, name);
  const kept = join(cwd, 'drizzle');
  const generated = join(dir, name, 'drizzle');
  const config = join(dir, name, 'drizzle.config.ts');
  const drizzle = join(cwd, 'node_modules/drizzle-kit/bin.cjs');

  const run = (entry: string, ...args: string[]) => {
    const output = execFileSync(process.execPath, [entry, ...args], { cwd, encoding: 'utf8' });

    process.stdout.write(output);

    return output;
  };

  cpSync(kept, generated, { recursive: true });
  writeFileSync(
    config,
    `import config from ${JSON.stringify(join(cwd, 'drizzle.config.ts'))};\nexport default { ...config, out: ${JSON.stringify(relative(cwd, generated))} };\n`,
  );
  run(drizzle, 'check');

  const result = run(drizzle, 'generate', '--config', config);

  if (!/No schema changes, nothing to migrate|Your SQL migration file/.test(result))
    throw new Error(`Drizzle did not complete schema generation in ${name}.`);

  if (after) run(after, generated);

  return globSync('**/*', { cwd: generated, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).slice(generated.length + 1))
    .filter(
      (file) =>
        !globSync(file, { cwd: kept }).length ||
        readFileSync(join(generated, file), 'utf8') !== readFileSync(join(kept, file), 'utf8'),
    );
};

/** Why a package's migrations can't be kept as they are, or null. */
const problemOf = (one: (typeof PACKAGES)[number]) => {
  try {
    const drift = driftOf(one);

    return drift.length
      ? `Migration drift in ${one.name}: ${drift.join(', ')}. Run pnpm db:generate in ${one.name} and commit its drizzle folder.`
      : null;
  } catch (error) {
    return `${one.name}: ${error instanceof Error ? error.message : String(error)}`;
  }
};

try {
  const problems = PACKAGES.map(problemOf).filter((problem) => problem !== null);

  if (problems.length > 0) throw new Error(problems.join('\n'));

  process.stdout.write('Migrations match the schemas.\n');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
