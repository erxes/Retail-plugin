import { toast } from 'erxes-ui';
import { type ReactNode, useEffect } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { useAddToCart } from '@/hooks/useStock';
import { byBarcode } from './catalog';

const SCAN_GAP = 50;

// A dialog the cashier has open takes the keys. A toast doesn't: erxes-ui's are non-modal
// dialogs (`aria-modal="false"`), and one shows after every order, so the next customer's
// scans would be lost while it does.
const dialogOpen = () =>
  document.querySelector(
    '[role="dialog"]:not([aria-modal="false"]), [role="alertdialog"]:not([aria-modal="false"])',
  ) !== null;

export const BarcodeListener = ({ children }: { children: ReactNode }) => {
  const { config } = useConfig();
  const addToCart = useAddToCart();

  useEffect(() => {
    let code = '';
    let last = 0;

    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return;

      if (dialogOpen()) {
        code = '';

        return;
      }

      const now = Date.now();

      if (now - last > SCAN_GAP) code = '';

      last = now;

      if (event.key === 'Enter' && code.length > 3) {
        // Enter would press the button last clicked too: a product's card would add it again.
        event.preventDefault();

        const product = byBarcode(config, code);

        if (product) addToCart(product);
        else toast({ variant: 'destructive', description: `${code} баркодтой бараа олдсонгүй` });

        code = '';

        return;
      }

      if (event.key.length === 1) code += event.key;
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [config, addToCart]);

  return children;
};
