import { networkInterfaces } from 'node:os';
import type { Sharing } from '@retail/pos-ui/till-app';
import { ipcMain, type WebContents } from 'electron';
import { z } from 'zod';
import { storeAddresses } from './addresses.ts';
import { CALL, LISTENS, News, PrintCall } from './bridge.ts';
import type { Hub } from './hub.ts';
import { keep, kept, tillAddress } from './kept.ts';
import type { NewsItem } from './news.ts';
import { createPrinting } from './print.ts';

const readSharing = (): Sharing => {
  const { sharing: on, port } = kept();

  return { on, addresses: on ? storeAddresses(networkInterfaces(), port) : [] };
};

/** Turns sharing on or off, one change after another: the hub starts anew to listen elsewhere. */
const createSharing = (hub: Hub) => {
  let last: Promise<unknown> = Promise.resolve();

  return (on: boolean) => {
    const mine = last.then(async () => {
      if (on !== kept().sharing) {
        keep({ sharing: on });
        await hub.restart();
      }

      return readSharing();
    });

    last = mine;

    return mine;
  };
};

const serve = (channel: string, answer: (input: unknown) => Promise<unknown>) => {
  ipcMain.handle(channel, (event, input: unknown) => {
    if (!event.senderFrame?.url.startsWith(tillAddress())) throw new Error('Only the till asks');

    return answer(input);
  });
};

/** Answers what the till's page asks of the app (`preload.ts`), and passes it the news. */
export const serveTill = ({
  contents,
  hub,
  news,
  installUpdate,
}: {
  contents: WebContents;
  hub: Hub;
  news: Record<News, NewsItem>;
  installUpdate: () => Promise<void>;
}) => {
  const printing = createPrinting(contents);
  const share = createSharing(hub);

  serve(CALL.print, (input) => printing.print(PrintCall.parse(input)));
  serve(CALL.printers, printing.list);
  serve(CALL.installUpdate, installUpdate);
  serve(CALL.readSharing, async () => readSharing());
  serve(CALL.changeSharing, (input) => share(z.boolean().parse(input)));

  ipcMain.on(LISTENS, (_event, name: unknown, listens: unknown) => {
    news[News.parse(name)].listen(z.boolean().parse(listens));
  });

  // A page that is left hears nothing more; the next one says when it listens.
  const leave = () => {
    for (const item of Object.values(news)) item.listen(false);
  };

  contents.on('did-start-navigation', ({ isMainFrame, isSameDocument }) => {
    if (isMainFrame && !isSameDocument) leave();
  });
  contents.on('render-process-gone', leave);
};
