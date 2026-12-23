import { IconSearch } from '@tabler/icons-react';
import { InputGroup, toast } from 'erxes-ui';
import { useAtom } from 'jotai';
import type { KeyboardEvent } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { useAddToCart } from '@/hooks/useStock';
import { searchAtom } from '@/store/ui.store';
import { byBarcode } from './catalog';
import { useShownProducts } from './useShownProducts';

/** A barcode's digits, as a scanner types them. */
const BARCODE = /^\d{6,}$/u;

/**
 * Finds a product by name, code or barcode. A code scanned while the cursor is here goes into the
 * cart, as a scan does anywhere else; so does the one product a search leaves, on Enter.
 */
export const Search = () => {
  const [search, setSearch] = useAtom(searchAtom);
  const { config } = useConfig();
  const { products } = useShownProducts();
  const addToCart = useAddToCart();

  const onKeyDown = (event: KeyboardEvent) => {
    const text = search.trim();

    if (event.key !== 'Enter' || !text) return;

    const only = products.length === 1 ? products[0] : undefined;
    const product = byBarcode(config, text) ?? only;

    if (product) {
      addToCart(product);
      setSearch('');
    } else if (BARCODE.test(text)) {
      toast({ variant: 'destructive', description: `${text} баркодтой бараа олдсонгүй` });
      setSearch('');
    }
  };

  return (
    <InputGroup className="w-full max-w-72 sm:w-60">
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
