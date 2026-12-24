import { toast } from 'erxes-ui';
import { useAtomValue, useSetAtom } from 'jotai';
import { useEffect } from 'react';
import { readSetup } from '@/modules/auth/setupLink';
import { setupAtom } from '@/store/connect.store';
import { tillAppAtom, updateAtom } from '@/store/device.store';

/** Hears what the till's app says: the setup link it was opened with, and an update to install. */
export const useAppEvents = () => {
  const app = useAtomValue(tillAppAtom);
  const setSetup = useSetAtom(setupAtom);
  const setUpdate = useSetAtom(updateAtom);

  useEffect(() => {
    if (!app) return undefined;

    const stopLinks = app.onSetupLink((link) => {
      const setup = readSetup(link);

      if (setup?.url) setSetup(setup);
      else
        toast({
          variant: 'destructive',
          title: 'Холбоос дутуу байна',
          description: 'erxes-ээс шинэ холбоос аваад дахин нээнэ үү.',
        });
    });

    const stopUpdates = app.updates?.onReady(setUpdate);

    return () => {
      stopLinks();
      stopUpdates?.();
    };
  }, [app, setSetup, setUpdate]);
};
