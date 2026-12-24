import { getDefaultStore } from 'jotai';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { findTillApp } from './device/findTillApp';
import { tillAppAtom } from './store/device.store';

const root = document.getElementById('root');

if (!root) throw new Error('index.html has no #root');

const start = async () => {
  // What keeps an app from saying which it is stops the hub too, and the till's pages say why.
  getDefaultStore().set(tillAppAtom, await findTillApp().catch(() => null));

  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
};

void start();
