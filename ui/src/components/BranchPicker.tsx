import { stored } from 'erxes-ui';
import { useAtom } from 'jotai';
import { parseAsString, useQueryState } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { ALL, PlaceSelect, useFirstPlace, useWorkingPlace } from './places.tsx';

/**
 * A page's place: the one in its address, else the one picked at the top of the sidebar;
 * undefined is every place the member works at.
 */
export const usePagePlace = () => {
  const working = useWorkingPlace() ?? ALL;
  const [branch, setBranch] = useQueryState('branch', parseAsString.withDefault(working));

  return [
    branch === ALL ? undefined : branch,
    (next: string | undefined) =>
      void setBranch(next === undefined || next === working ? null : next),
  ] as const;
};

/** The place last picked on a board, kept in this browser: the board opens there next time. */
const lastBoardPlaceState = stored({ key: 'retail.boardPlace', schema: z.string(), initial: '' });

/**
 * A board's place, for a page that shows one place at a time: the page's or the sidebar's, else
 * the one last picked on a board, else the first warehouse the member works at, so it never opens
 * empty.
 */
export const useBoardPlace = () => {
  const [branchId, setBranchId] = usePagePlace();
  const [last, setLast] = useAtom(lastBoardPlaceState);
  const first = useFirstPlace(last);

  return {
    branchId: branchId ?? first.branchId,
    setBranchId: (next: string | undefined) => {
      setBranchId(next);

      if (next) setLast(next);
    },
    pending: first.pending,
  };
};

/**
 * A report's or board's own place, starting from where the member works now; `all` offers every
 * place the member works at too, for a page that can sum them.
 */
export const BranchPicker = ({
  value,
  onChange,
  all = true,
}: {
  value: string | undefined;
  onChange: (next: string | undefined) => void;
  all?: boolean;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="w-56">
      <PlaceSelect
        value={value ?? ''}
        onValueChange={(next) => onChange(next || undefined)}
        allLabel={all ? t('all-my-places', 'All my places') : undefined}
      />
    </div>
  );
};
