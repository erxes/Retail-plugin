import { memberQueries } from '@erxes/core-contract/client';
import { IconUserOff, IconUserPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { MemberInline, SelectMember, toast } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { PickInLine, StillToPick } from './PickInLine.tsx';
import { usePlacesRefresh } from './usePlaces.ts';

interface PickedBy {
  branchId: string;
  /** None for the warehouse's general list. */
  gateId: string | null;
  keeperId: string | null;
}

/** Hands a gate's list, or the general one, to another keeper, or to none. */
const useHandOver = ({ branchId, gateId }: PickedBy) => {
  const refresh = usePlacesRefresh();

  const done = {
    onSuccess: refresh,
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  };

  const gate = useMutation(orpc.places.updateGate.mutationOptions(done));
  const general = useMutation(orpc.places.update.mutationOptions(done));

  return (keeperId: string | null) =>
    gateId ? gate.mutate({ id: gateId, keeperId }) : general.mutate({ branchId, keeperId });
};

/** Who picks a gate's list, or the warehouse's general one, to hand it to someone else in place. */
export const KeeperPick = (list: PickedBy) => {
  const { t } = useTranslation('retail');
  const manages = useCan()(PERMISSIONS.placeManage);
  const handOver = useHandOver(list);
  const { keeperId } = list;

  const keeper = keeperId ? (
    <MemberInline memberId={keeperId} members={memberQueries} />
  ) : (
    <StillToPick
      icon={manages ? IconUserPlus : IconUserOff}
      words={manages ? t('pick-keeper', 'Pick a keeper') : t('no-keeper', 'No keeper')}
    />
  );

  if (!manages)
    return <span className="flex min-w-0 items-center gap-1.5 px-3 text-xs">{keeper}</span>;

  return (
    <PickInLine
      shown={keeper}
      renderPicker={(close) => (
        <SelectMember.Content
          members={memberQueries}
          value={keeperId}
          onValueChange={(picked) => handOver(typeof picked === 'string' ? picked : null)}
          onPick={close}
        />
      )}
    />
  );
};
