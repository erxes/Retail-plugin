import { resolve } from 'node:path';
import { preset } from '@erxes/lint';
import { configDefaults, defineConfig } from 'vite-plus';
import { noSkips } from './tools/test/no-skips.ts';

const tsrs = 'OXLINT_TSGOLINT_PATH=node_modules/.bin/tsrs-lint';

const reactDoctor = 'react-doctor --no-score --no-supply-chain --blocking warning';

const tracked = { input: [{ auto: true }, 'pnpm-lock.yaml'] };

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
      'pnpm-lock.yaml',
    ],
  },
  lint: {
    ...preset,
    ignorePatterns: ['**/node_modules/**', '**/dist/**', 'coverage/**'],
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
    ],
  },
});
