import { defineConfig } from '@rsbuild/core';
import { pluginBabel } from '@rsbuild/plugin-babel';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import reactCompiler from 'babel-plugin-react-compiler';

// The till's pages, a single-page app the hub serves. In development the hub runs on
// HUB_URL and this proxies its /rpc.
export default defineConfig({
  plugins: [
    pluginReact(),
    // The React Compiler memoizes components and hooks; it runs on our source before SWC.
    pluginBabel({
      include: /[\\/]src[\\/]/,
      babelLoaderOptions: (options) => {
        options.plugins ??= [];
        options.plugins.unshift(reactCompiler);
      },
    }),
  ],
  // The stylesheet is an entry of its own, so no module imports it for its side effect.
  source: { entry: { index: ['./src/styles.css', './src/index.tsx'] } },
  resolve: { alias: { '@': './src' } },
  html: { title: 'erxes POS', favicon: './public/favicon.ico' },
  server: {
    port: Number(process.env.POS_UI_PORT) || 3488,
    proxy: { '/rpc': process.env.HUB_URL ?? 'http://localhost:3489' },
    historyApiFallback: true,
  },
  tools: { postcss: (_options, { addPlugins }) => addPlugins(tailwindcss()) },
});
