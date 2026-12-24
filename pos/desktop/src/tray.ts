import { join } from 'node:path';
import { app, Menu, nativeImage, Tray } from 'electron';
import { config } from './config.ts';

/** Windows takes the size it needs out of the `.ico`; a Mac has one size. */
const icon = () =>
  process.platform === 'win32'
    ? join(config.assets, 'icon.ico')
    : nativeImage.createFromPath(join(config.assets, 'tray.png')).resize({ width: 18, height: 18 });

/** The app's place beside the clock while its window is closed: sales that wait still go out. */
export const createTray = ({ onOpen }: { onOpen: () => void }) => {
  const tray = new Tray(icon());

  tray.setToolTip('erxes POS');
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: 'Касс нээх', click: onOpen },
      { type: 'separator' },
      { label: 'Гарах', click: () => app.quit() },
    ]),
  );
  tray.on('click', onOpen);
  // This also holds on to it: an icon nothing holds goes away.
  app.once('quit', () => tray.destroy());
};
