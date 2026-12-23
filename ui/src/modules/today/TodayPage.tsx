import { IconBuildingWarehouse, IconSunrise } from '@tabler/icons-react';
import {
  AppBreadcrumb,
  Button,
  Empty,
  PageContainer,
  PageHeader,
  ScrollArea,
  Spinner,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PERMISSIONS } from '@retail/api/permissions';
import { BranchPicker, useBoardPlace } from '~/components/BranchPicker.tsx';
import { useCan } from '~/components/useCan.ts';
import { paths } from '~/layout/paths.ts';
import { Alerts } from './TodayAlerts.tsx';
import { TodayNotes } from './TodayNotes.tsx';
import { Evening, Gates, Steps, Trips } from './TodayParts.tsx';
import { useToday } from './useToday.ts';
import { LoadError } from '~/components/LoadError.tsx';

/**
 * A warehouse's day on one page: what goes out today, which gate holds it up, and tonight from
 * whom how many goods and how much money come back. Each count opens the work behind it.
 */
export const TodayPage = () => {
  const { t } = useTranslation('retail');
  const { branchId, setBranchId, pending } = useBoardPlace();
  const board = useToday(branchId);
  const opens = useCan()(PERMISSIONS.placeManage);

  return (
    <PageContainer>
      <PageHeader>
        <PageHeader.Start>
          <AppBreadcrumb items={[{ label: t('today', 'Today'), icon: IconSunrise }]} />
        </PageHeader.Start>
        <PageHeader.End>
          <BranchPicker value={branchId} onChange={setBranchId} all={false} />
        </PageHeader.End>
      </PageHeader>
      <ScrollArea fitWidth>
        <div className="@container mx-auto flex w-full max-w-screen-xl flex-col gap-3 p-4">
          {!branchId && pending && <Spinner area="lg" />}
          {!branchId && !pending && (
            <Empty>
              <Empty.Header>
                <Empty.Title>{t('today-no-place', 'No warehouse or store yet')}</Empty.Title>
                <Empty.Description>
                  {t(
                    'today-no-place-hint',
                    'A warehouse’s day shows here: its orders by step, its gates, trips and tonight’s handover.',
                  )}
                </Empty.Description>
              </Empty.Header>
              {opens && (
                <Empty.Content>
                  <Button render={<Link to={paths.places} />}>
                    <IconBuildingWarehouse />
                    {t('open-warehouse', 'Open a warehouse')}
                  </Button>
                </Empty.Content>
              )}
            </Empty>
          )}
          {branchId && board.isPending && <Spinner area="lg" />}
          {board.error && <LoadError error={board.error} />}
          {board.data && branchId && (
            <>
              <Steps board={board.data} branchId={branchId} />
              <TodayNotes branchId={branchId} />
              <div className="grid gap-3 @4xl:grid-cols-2">
                <Gates board={board.data} />
                <Trips board={board.data} />
              </div>
              <Evening board={board.data} />
              <Alerts board={board.data} />
            </>
          )}
        </div>
      </ScrollArea>
    </PageContainer>
  );
};
