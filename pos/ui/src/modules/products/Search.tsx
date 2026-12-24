import { IconSearch } from '@tabler/icons-react';
import { InputGroup, toast } from 'erxes-ui';
import { useAtom } from 'jotai';
import { type KeyboardEvent, useState } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { useAddToCart } from '@/hooks/useStock';
import { searchAtom } from '@/store/ui.store';
import { byBarcode } from './catalog';
import { createScanner } from './scanner';
import { useShownProducts } from './useShownProducts';

/** A barcode's digits, as a scanner types them. */
const BARCODE = /^\d{6,}$/u;

/**
 * Finds a product by name, code or barcode. A code scanned while the cursor is here goes into the
 * cart, as a scan does anywhere else, whatever the keyboard made of it; so does the one product a
 * search leaves, on Enter.
 */
export const Search = () => {
  const [search, setSearch] = useAtom(searchAtom);
  const { config } = useConfig();
  const { products } = useShownProducts();
  const addToCart = useAddToCart();
  const [scanner] = useState(createScanner);

  const onKeyDown = (event: KeyboardEvent) => {
    const scanned = scanner.read(event.nativeEvent);
    const text = search.trim();

    if (event.key !== 'Enter' || !text) return;

    const only = products.length === 1 ? products[0] : undefined;
    const product = byBarcode(config, text) ?? (scanned && byBarcode(config, scanned)) ?? only;
    const barcode = [text, scanned ?? ''].find((one) => BARCODE.test(one));

    if (product) {
      addToCart(product);
      setSearch('');
    } else if (barcode) {
      toast({ variant: 'destructive', description: `${barcode} баркодтой бараа олдсонгүй` });
      setSearch('');
    }
  };

  return (
    <InputGroup className="w-full sm:w-60">
      <InputGroup.Addon>
        <IconSearch aria-hidden />
      </InputGroup.Addon>
      <InputGroup.Input
        type="search"
        aria-label="Бараа хайх"
        placeholder="Бараа хайх…"
        onChange={(event) => setSearch(event.target.value)}
        onKeyDown={onKeyDown}
        value={search}
      />
    </InputGroup>
  );
};
