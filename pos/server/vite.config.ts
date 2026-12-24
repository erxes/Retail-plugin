import { defineConfig } from 'vite-plus';

// `pnpm build` makes dist/main.mjs, the hub for Node in one file: the Windows app takes it alone,
// with no node_modules beside it, so every dependency goes in.
export default defineConfig({
  pack: {
    entry: ['src/main.ts'],
    format: 'esm',
    platform: 'node',
    target: 'node24',
    dts: false,
    sourcemap: true,
    deps: { alwaysBundle: /./, onlyBundle: false },
  },
});
