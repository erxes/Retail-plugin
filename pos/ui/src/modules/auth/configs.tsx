import { Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { type ReactNode, useEffect } from 'react';
import { configAtom, configLoadingAtom } from '@/store/config.store';
import { paperAtom } from '@/store/device.store';
import { scrollWidthAtom } from '@/store/ui.store';

const useScrollWidth = () => {
  const width = useAtomValue(scrollWidthAtom);

  useEffect(() => {
    if (width <= 8) return undefined;

    const root = document.documentElement.style;

    root.setProperty('--till-scroll-width', `${width}px`);

    return () => {
      root.removeProperty('--till-scroll-width');
    };
  }, [width]);
};

/** Tells the stylesheet the paper's width: receipts are laid out for it, on screen and in print. */
const usePaper = () => {
  const paper = useAtomValue(paperAtom);

  useEffect(() => {
    document.documentElement.dataset.paper = String(paper);
  }, [paper]);
};

export const Configs = ({ children }: { children: ReactNode }) => {
  useScrollWidth();
  usePaper();

  const loading = useAtomValue(configLoadingAtom);
  const config = useAtomValue(configAtom);
  const name = config?.pos.name;
  const primary = config?.pos.uiOptions.colors?.primary;

  useEffect(() => {
    if (name) document.title = name;
  }, [name]);

  useEffect(() => {
    if (!primary) return undefined;

    const root = document.documentElement.style;

    root.setProperty('--primary', primary);

    return () => {
      root.removeProperty('--primary');
    };
  }, [primary]);

  if (loading) return <Spinner area="lg" containerClassName="h-screen" />;

  return children;
};
