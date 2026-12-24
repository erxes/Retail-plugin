import { shell, type WebContents } from 'electron';
import { log } from './log.ts';

// What the till's page may do in the app: go nowhere else, and use only what it needs.

/** Copying a receipt's number; the till asks for nothing else. */
const ALLOWED = new Set(['clipboard-sanitized-write']);

/** Opens a web address in the computer's browser; the app follows no other kind of link. */
const openOutside = (url: string) => {
  if (!/^https?:/i.test(url)) {
    log.warn('a link was not opened', { url });

    return;
  }

  shell.openExternal(url).catch((error: unknown) => {
    log.warn('the browser did not open', { err: error, url });
  });
};

/** Keeps the page to the addresses `isOwn` knows: any other it asks for opens in the browser. */
export const guard = (contents: WebContents, isOwn: (url: string) => boolean) => {
  contents.on('will-frame-navigate', (event) => {
    if (isOwn(event.url)) return;

    event.preventDefault();

    if (event.isMainFrame) openOutside(event.url);
  });

  contents.on('will-redirect', (event) => {
    if (!isOwn(event.url)) event.preventDefault();
  });

  contents.setWindowOpenHandler(({ url }) => {
    openOutside(url);

    return { action: 'deny' };
  });

  const { session } = contents;

  session.setPermissionCheckHandler((_contents, permission) => ALLOWED.has(permission));
  session.setPermissionRequestHandler((_contents, permission, answer) => {
    const allowed = ALLOWED.has(permission);

    if (!allowed) log.warn('the page may not use this', { permission });

    answer(allowed);
  });
};
