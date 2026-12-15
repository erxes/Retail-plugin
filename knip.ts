import type { KnipConfig } from 'knip';

const config: KnipConfig = {
  workspaces: {
    '.': {
      entry: ['{tools,migration,scripts}/*.ts'],
      project: ['*.ts', '{tools,migration,scripts}/**/*.ts'],
      ignoreDependencies: ['tsrs'],
    },
    api: {
      project: ['src/**/*.ts'],
    },
    ui: {
      entry: ['src/config.tsx', 'src/Retail.tsx'],
      project: ['src/**/*.{ts,tsx,css}'],
    },
    'pos/server': { project: ['src/**/*.ts'] },
    'pos/ui': { project: ['src/**/*.{ts,tsx,css}'] },
  },
};

export default config;
