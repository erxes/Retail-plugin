import { IconCashRegister } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, Empty, Spinner, toast, type TRecordSlotProps } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { type Place, usePlace } from '@/places/usePlaces.ts';
import { DetailScroll } from '~/components/DetailScroll.tsx';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { PosForm } from './PosForm.tsx';
import { HubCard, TillPasswords } from './PosHub.tsx';
import { usePosList, usePosRefresh } from './usePos.ts';

/** A place without tills yet: its POS opens here, named after it. */
const OpenPos = ({ place }: { place: Place }) => {
  const { t } = useTranslation('retail');
  const refresh = usePosRefresh();
  const manages = useCan()(PERMISSIONS.settingsManage);

  const create = useMutation(
    orpc.pos.create.mutationOptions({
      onSuccess: refresh,
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (
    <Empty>
      <Empty.Header>
        <Empty.Media variant="icon">
          <IconCashRegister />
        </Empty.Media>
        <Empty.Title>{t('no-tills', 'No tills here yet')}</Empty.Title>
        <Empty.Description>
          {t(
            'no-tills-hint',
            'Open its POS: the tills here then sell through a hub in the place, offline too, and their paid orders take goods from its stock.',
          )}
        </Empty.Description>
      </Empty.Header>
      {manages && (
        <Button
          disabled={create.isPending}
          onClick={() => create.mutate({ branchId: place.branchId, name: place.name })}
        >
          <IconCashRegister />
          {t('open-pos', 'Open its POS')}
        </Button>
      )}
    </Empty>
  );
};

/** A warehouse's or store's tills: its POS, the hub that runs them and who signs in. */
export const PlacePos = ({ contentId }: TRecordSlotProps) => {
  const { t } = useTranslation('retail');
  const place = usePlace(contentId);
  const list = usePosList();
  const pos = list.data?.items.find((one) => one.branchId === contentId);

  if (place.isPending || list.isPending) return <Spinner area="lg" />;

  if (!place.data) return null;

  if (place.data.kind === 'gate')
    return (
      <p className="p-4 text-sm text-muted-foreground">
        {t('gate-tills', 'A gate sells through its warehouse’s tills.')}
      </p>
    );

  if (!pos) return <OpenPos place={place.data} />;

  return (
    <DetailScroll>
      <div className="flex flex-col gap-4 p-4">
        <HubCard pos={pos} />
        <PosForm key={pos.updatedAt.toISOString()} pos={pos} />
        <TillPasswords pos={pos} />
      </div>
    </DetailScroll>
  );
};
