import { type ReactNode, useEffect, useEffectEvent, useRef } from 'react';
import { createPortal } from 'react-dom';

const IMAGE_WAIT_MS = 1000;

const imagesLoaded = async (root: HTMLElement | null) => {
  const loading = [...(root?.querySelectorAll('img') ?? [])]
    .filter((image) => !image.complete)
    .map((image) => image.decode().catch(() => undefined));

  await Promise.race([
    Promise.all(loading),
    new Promise((resolve) => setTimeout(resolve, IMAGE_WAIT_MS)),
  ]);
};

export const PrintPortal = ({ children, onDone }: { children: ReactNode; onDone: () => void }) => {
  const done = useEffectEvent(onDone);
  const root = useRef<HTMLDivElement>(null);
  const printed = useRef(false);

  useEffect(() => {
    if (printed.current) return;

    printed.current = true;

    const print = async () => {
      await imagesLoaded(root.current);
      window.print();
      done();
    };

    void print();
  }, []);

  return createPortal(
    <div ref={root} className="print-portal">
      {children}
    </div>,
    document.body,
  );
};
