import { IconCashRegister } from '@tabler/icons-react';
import { useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { GroupAction } from './PlaceGroup.tsx';
import { PLACE_TYPE } from './usePlaces.ts';

/** How many tills a place has connected, opening them; nothing where it sells at none. */
export const PlaceTills = ({ branchId, tills }: { branchId: string; tills: number | null }) => {
  const { t } = useTranslation('retail');
  const { open } = useOpenRecord();

  if (tills === null) return null;

  return (
    <GroupAction
      icon={IconCashRegister}
      label={
        tills > 0
          ? t('till-count', { count: tills, defaultValue: '{{count}} tills' })
          : t('no-tills-yet', 'No tills connected')
      }
      muted={tills === 0}
      onSelect={() => open({ contentType: PLACE_TYPE, contentId: branchId, tab: 'pos' })}
    />
  );
};
