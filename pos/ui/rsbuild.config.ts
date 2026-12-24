import { resolve } from 'node:path';
import { defineConfig } from '@rsbuild/core';
import { pluginBabel } from '@rsbuild/plugin-babel';
import { pluginReact } from '@rsbuild/plugin-react';
import tailwindcss from '@tailwindcss/postcss';
import reactCompiler from 'babel-plugin-react-compiler';

// The till's pages, a single-page app the hub serves, or a tablet's app with the hub in a web
// worker of the page (`src/hub`). In development the hub runs on HUB_URL and this proxies its /rpc.
export default defineConfig({
  plugins: [
    pluginReact(),
    // The React Compiler memoizes components and hooks; it runs on our source before SWC. Only the
    // till's: the hub's and the API's, which the worker is built of, have neither.
    pluginBabel({
      include: resolve(import.meta.dirname, 'src'),
      babelLoaderOptions: (options) => {
        options.plugins ??= [];
        options.plugins.unshift(reactCompiler);
      },
    }),
  ],
  // The stylesheet is an entry of its own, so no module imports it for its side effect.
  source: { entry: { index: ['./src/styles.css', './src/index.tsx'] } },
  resolve: { alias: { '@': './src' } },
  html: {
    title: 'erxes POS',
    favicon: './public/favicon.ico',
    // Opened in a tablet's browser, the page ends above the keyboard; the tablet apps see to it themselves.
    meta: {
      viewport: 'width=device-width, initial-scale=1.0, interactive-widget=resizes-content',
    },
  },
  // The oldest browsers the till's stylesheet works in: the oldest WebView the Android app takes, and
  // the oldest iPadOS the iPad app does.
  output: { overrideBrowserslist: ['chrome >= 111', 'ios_saf >= 16.4'] },
  server: {
    port: Number(process.env.POS_UI_PORT) || 3488,
    proxy: { '/rpc': process.env.HUB_URL ?? 'http://localhost:3489' },
    historyApiFallback: true,
  },
  tools: { postcss: (_options, { addPlugins }) => addPlugins(tailwindcss()) },
});
