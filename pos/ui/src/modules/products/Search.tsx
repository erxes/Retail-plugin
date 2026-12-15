import { IconSearch } from '@tabler/icons-react';
import { InputGroup } from 'erxes-ui';
import { useAtom } from 'jotai';
import { searchAtom } from '@/store/ui.store';

export const Search = () => {
  const [search, setSearch] = useAtom(searchAtom);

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
        value={search}
      />
    </InputGroup>
  );
};
