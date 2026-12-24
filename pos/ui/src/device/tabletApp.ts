import { App } from '@capacitor/app';
import { z } from 'zod';
import { androidUpdates } from './androidUpdates';
import { announcer } from './announcer';
import { till } from './plugin';
import { PRINT_PROBLEMS, type Tablet, type TillApp } from './tillApp';

const Problem = z.enum(PRINT_PROBLEMS);

/** The page was loaded again in an app already open, which keeps the link it was started with. */
const loadedAgain = () =>
  performance
    .getEntriesByType('navigation')
    .some((entry) => 'type' in entry && entry.type === 'reload');

/**
 * The setup links the app is opened with. The app hands over the one it was started with as an
 * event too, so it is asked for only to be sure none is missed.
 */
const hearSetupLinks = async (say: (link: string) => void, last: () => string | undefined) => {
  await App.addListener('appUrlOpen', ({ url }) => say(url));

  const started = await App.getLaunchUrl();

  if (started?.url && started.url !== last() && !loadedAgain()) say(started.url);
};

/** The till's app on a tablet, over its own plugin and Capacitor's. */
export const tabletApp = async (platform: Tablet): Promise<TillApp> => {
  const { version } = await till.info();
  const links = announcer();

  void hearSetupLinks(links.say, links.last);

  return {
    platform,
    version,
    print: async (job) => Problem.nullable().parse((await till.print(job)).problem),
    printers: async () => (await till.printers()).printers,
    onSetupLink: links.listen,
    ...(platform === 'android' && { updates: androidUpdates(version) }),
  };
};
