import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preset } from '@erxes/lint';
import { configDefaults, defineConfig } from 'vite-plus';
import { noSkips } from './tools/test/no-skips.ts';

const tsrs = 'OXLINT_TSGOLINT_PATH=node_modules/.bin/tsrs-lint';

const reactDoctor = 'react-doctor --no-score --no-supply-chain --blocking warning';

const tracked = { input: [{ auto: true }, 'pnpm-lock.yaml'] };

// The POS hub's server and its Windows app are a plugin's api/ again, run in the shop: every preset
// rule for a path in api/ holds for the same path in them.
const presetOverrides = preset.overrides.map((override) => ({
  ...override,
  files: override.files.flatMap((glob) =>
    glob.startsWith('api/')
      ? ['api', 'pos/server', 'pos/desktop'].map((dir) => `${dir}/${glob.slice('api/'.length)}`)
      : [glob],
  ),
}));

// The till (pos/ui) is its own app, not a remote web loads, so the rules that keep a plugin page on
// erxes-ui and web's styles are not its rules. Every React rule of ui/ holds for it.
const uiOverride = preset.overrides.find((override) => override.files.includes('ui/**'));

const tillOverride = uiOverride && {
  ...uiOverride,
  files: ['pos/ui/**'],
  rules: Object.fromEntries(
    Object.entries(uiOverride.rules ?? {}).filter(
      ([rule]) => rule.startsWith('react/') || rule === 'import/no-unassigned-import',
    ),
  ),
};

const tillConfigs = {
  // The bundler reads its config's default export and the dev server's ports from the shell.
  files: ['pos/ui/rsbuild.config.ts'],
  rules: { 'node/no-process-env': 'off' as const, 'import/no-default-export': 'off' as const },
};

export default defineConfig({
  run: {
    tasks: {
      check: {
        command: `erxes-check-escapes && erxes-check-copies && ${tsrs} vp check && ${reactDoctor} && knip && erxes-check-docs && pnpm check:generated`,
        cache: tracked,
      },
      fix: { command: `${tsrs} vp check --fix`, cache: false },
      test: { command: 'vp test run', cache: { ...tracked, env: ['DATA_TEST_URL'] } },
    },
  },
  fmt: {
    singleQuote: true,
    sortPackageJson: true,
    ignorePatterns: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      'api/drizzle/**',
      'pos/server/drizzle/**',
      // The Android and Xcode projects, whose formatters are their own.
      'pos/mobile/{android,ios}/**',
      'pos/desktop/release/**',
      'pnpm-lock.yaml',
    ],
  },
  lint: {
    ...preset,
    ignorePatterns: [
      '**/node_modules/**',
      '**/dist/**',
      'coverage/**',
      'pos/mobile/{android,ios}/**',
      'pos/desktop/release/**',
    ],
    overrides: [...presetOverrides, ...(tillOverride ? [tillOverride, tillConfigs] : [])],
  },
  test: {
    reporters: [...configDefaults.reporters, noSkips()],
    projects: [
      {
        root: 'api',
        test: {
          name: 'api',
          include: ['src/**/*.test.ts'],
          environment: 'node',
          setupFiles: [resolve(import.meta.dirname, 'api/src/test/setup.ts')],
          env: {
            CORE_URL: 'http://127.0.0.1:9',
            PLUGIN_SECRET: 'test-secret-'.padEnd(32, 'x'),
            LOG_LEVEL: 'silent',
          },
        },
      },
      {
        root: 'ui',
        resolve: {
          alias: {
            '@': resolve(import.meta.dirname, 'ui/src/modules'),
            '~': resolve(import.meta.dirname, 'ui/src'),
          },
        },
        test: {
          name: 'ui',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
          environment: 'happy-dom',
          // erxes-ui's Editor imports its stylesheet, which only Vite can load.
          server: { deps: { inline: [/@erxes\/ui/] } },
        },
      },
      {
        root: 'pos/server',
        test: {
          name: 'pos-server',
          include: ['src/**/*.test.ts'],
          environment: 'node',
          // The files share the database file and the stand-in's port.
          fileParallelism: false,
          // Its own file each run, so a run never starts from what another left.
          env: {
            DATA_FILE: join(tmpdir(), `retail-pos-test-${process.pid}.db`),
            LOG_LEVEL: 'silent',
          },
        },
      },
      {
        root: 'pos/ui',
        resolve: { alias: { '@': resolve(import.meta.dirname, 'pos/ui/src') } },
        test: {
          name: 'pos-ui',
          include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
          environment: 'happy-dom',
          server: { deps: { inline: [/@erxes\/ui/] } },
        },
      },
      {
        root: 'pos/desktop',
        test: { name: 'pos-desktop', include: ['src/**/*.test.ts'], environment: 'node' },
      },
    ],
  },
});
