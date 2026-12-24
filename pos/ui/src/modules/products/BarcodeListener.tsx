import { toast } from 'erxes-ui';
import { type ReactNode, useEffect, useState } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { useAddToCart } from '@/hooks/useStock';
import { byBarcode } from './catalog';
import { createScanner } from './scanner';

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
  const [scanner] = useState(createScanner);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return;

      if (dialogOpen()) {
        scanner.forget();

        return;
      }

      const code = scanner.read(event);

      if (!code) return;

      // Enter would press the button last clicked too: a product's card would add it again.
      event.preventDefault();

      const product = byBarcode(config, code);

      if (product) addToCart(product);
      else toast({ variant: 'destructive', description: `${code} баркодтой бараа олдсонгүй` });
    };

    window.addEventListener('keydown', onKey);

    return () => window.removeEventListener('keydown', onKey);
  }, [config, addToCart, scanner]);

  return children;
};
