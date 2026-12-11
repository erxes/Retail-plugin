import { pluginModuleFederation } from '@module-federation/rsbuild-plugin';
import { defineConfig } from '@rsbuild/core';
import { pluginBabel } from '@rsbuild/plugin-babel';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import reactCompiler from 'babel-plugin-react-compiler';
import { SHARED } from 'erxes-ui/federation';

export default defineConfig({
  plugins: [
    // The host shares react/jsx-runtime but not jsx-dev-runtime when it is a production build
    // (core's web image, `pnpm dev`), so the remote compiles JSX for production in development too.
    pluginReact({ swcReactOptions: { development: false } }),
    pluginBabel({
      include: /[\\/]src[\\/]/,
      babelLoaderOptions: (options) => {
        options.plugins ??= [];
        options.plugins.unshift(reactCompiler);
      },
    }),
    pluginModuleFederation({
      name: 'retail_ui',
      filename: 'remoteEntry.js',
      exposes: { './config': './src/config.tsx', './retail': './src/Retail.tsx' },
      dts: false,
      shared: Object.fromEntries(
        SHARED.map((name) => [name, { singleton: true, requiredVersion: false, import: false }]),
      ),
    }),
  ],
  source: { entry: { index: './src/index.ts' } },
  resolve: { alias: { '@': './src/modules', '~': './src' } },
  output: { assetPrefix: 'auto' },
  dev: { assetPrefix: true, lazyCompilation: false },
  server: { port: Number(process.env.UI_PORT) || 3099, cors: { origin: '*' } },
  tools: { postcss: (_options, { addPlugins }) => addPlugins(tailwindcss()) },
});
