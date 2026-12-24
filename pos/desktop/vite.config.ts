import { defineConfig } from 'vite-plus';

const shared = {
  platform: 'node' as const,
  target: 'node24',
  dts: false,
  // Everything goes in but Electron itself, so the packaged app has no node_modules.
  deps: { neverBundle: ['electron'], onlyBundle: false as const },
};

export default defineConfig({
  pack: [
    { ...shared, entry: ['src/main.ts', 'src/hubProcess.ts'], format: 'esm' },
    // What runs in the till's page before it has no modules but CommonJS there.
    { ...shared, entry: ['src/preload.ts'], format: 'cjs' },
  ],
  test: {
    include: ['src/**/*.test.ts', 'test/**/*.test.ts'],
    environment: 'node',
    // The app opens and closes for these, on a slow computer too.
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
