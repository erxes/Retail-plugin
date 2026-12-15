import { IconCashRegister, IconPlus } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import {
  AppBreadcrumb,
  Empty,
  PageContainer,
  PageHeader,
  ScrollArea,
  Select,
  Spinner,
  Tabs,
  toast,
} from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { usePlaces } from '@/places/usePlaces.ts';
import { useCan } from '~/components/useCan.ts';
import { orpc } from '~/orpc.ts';
import { PosForm } from './PosForm.tsx';
import { HubCard, TillPasswords } from './PosHub.tsx';
import { type Pos, usePosList, usePosRefresh } from './usePos.ts';

/** A POS for a store that has none, named after it. */
const AddPos = ({ taken, onAdded }: { taken: Set<string>; onAdded: (id: string) => void }) => {
  const { t } = useTranslation('retail');
  const refresh = usePosRefresh();

  const stores = (usePlaces().data?.items ?? []).filter(
    (place) => place.kind === 'store' && !taken.has(place.branchId),
  );

  const create = useMutation(
    orpc.pos.create.mutationOptions({
      onSuccess: (pos) => {
        refresh();
        onAdded(pos.id);
      },
      onError: (error) => toast({ variant: 'destructive', description: error.message }),
    }),
  );

  return (
    <Select
      value=""
      disabled={stores.length === 0 || create.isPending}
      onValueChange={(branchId) => {
        const store = stores.find((place) => place.branchId === branchId);

        if (store) create.mutate({ branchId: store.branchId, name: store.name });
      }}
    >
      <Select.Trigger aria-label={t('add-pos', 'Add a POS')} className="w-auto">
        <IconPlus />
        <Select.Value placeholder={t('add-pos', 'Add a POS')} />
      </Select.Trigger>
      <Select.Content>
        {stores.map((store) => (
          <Select.Item key={store.branchId} value={store.branchId}>
            {store.name}
          </Select.Item>
        ))}
      </Select.Content>
    </Select>
  );
};

const PosSettings = ({ pos }: { pos: Pos }) => (
  <div className="flex flex-col gap-4">
    <HubCard pos={pos} />
    <PosForm key={pos.updatedAt.toISOString()} pos={pos} />
    <TillPasswords pos={pos} />
  </div>
);

/** The stores' tills: each store's POS, its hub, who signs in and how it sells. */
export const PosSettingsPage = () => {
  const { t } = useTranslation('retail');
  const { data, isPending, error } = usePosList();
  const manages = useCan()(PERMISSIONS.settingsManage);
  const items = data?.items ?? [];
  const [picked, setPicked] = useState<string | null>(null);
  const current = items.find((pos) => pos.id === picked) ?? items[0];

  const add = manages && (
    <AddPos taken={new Set(items.map((pos) => pos.branchId))} onAdded={setPicked} />
  );

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb
            items={[{ label: t('pos-settings', 'Tills (POS)'), icon: IconCashRegister }]}
          />
        </PageHeader.Start>
        <PageHeader.End>{add}</PageHeader.End>
      </PageHeader>
      <ScrollArea className="min-h-0 flex-1">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-6">
          {isPending && <Spinner />}
          {error && <p className="text-sm text-destructive">{error.message}</p>}
          {!isPending && items.length === 0 && (
            <Empty>
              <Empty.Header>
                <Empty.Title>{t('pos-empty', 'No POS yet')}</Empty.Title>
                <Empty.Description>
                  {t(
                    'pos-empty-hint',
                    'Give a store its POS, issue its hub a token, and set the cashiers’ till passwords.',
                  )}
                </Empty.Description>
              </Empty.Header>
              {add}
            </Empty>
          )}
          {items.length > 1 && current && (
            <Tabs value={current.id} onValueChange={setPicked}>
              <Tabs.List>
                {items.map((pos) => (
                  <Tabs.Trigger key={pos.id} value={pos.id}>
                    {pos.name}
                  </Tabs.Trigger>
                ))}
              </Tabs.List>
            </Tabs>
          )}
          {current && <PosSettings pos={current} />}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
