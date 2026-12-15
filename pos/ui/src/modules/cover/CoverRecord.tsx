import { IconAlertCircle, IconCalculator, IconClockCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Empty } from 'erxes-ui';
import { useQueryState } from 'nuqs';
import { formatDate } from '@/lib/dates';
import { orpc } from '@/lib/orpc';
import { PanelLoading, retryUnlessMissing, SidePanelHeader } from '@/modules/records/SidePanel';
import { CoverForm } from './CoverForm';
import { CoverPeriod } from './CoverPeriod';
import { CoverStatusBadge } from './CoverStatus';
import { useFetchAmounts } from './useCoverForm';

export const NEW_COVER = 'new';

const NewCover = () => {
  const [, setId] = useQueryState('id');
  const amounts = useFetchAmounts(undefined, (cover) => void setId(cover.id));

  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
      <div className="border-b px-3 pb-2">
        <CoverPeriod
          beginAt={null}
          endAt={null}
          locked={false}
          loading={amounts.isPending}
          onFetch={amounts.mutate}
        />
      </div>
      <Empty>
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconCalculator />
          </Empty.Media>
          <Empty.Title>Хаалтын дүн татаагүй байна</Empty.Title>
          <Empty.Description>
            Дуусах огноо, цагаа сонгоод системийн дүнг татна уу. Дараа нь бэлэн мөнгө болон бусад
            төлбөрөө тоолж оруулна.
          </Empty.Description>
        </Empty.Header>
      </Empty>
    </div>
  );
};

const CoverBody = ({ id, isPage, onDone }: { id: string; isPage: boolean; onDone: () => void }) => {
  const {
    data: cover,
    error,
    refetch,
  } = useQuery({
    ...orpc.covers.detail.queryOptions({ input: { id } }),
    retry: retryUnlessMissing,
  });

  if (error)
    return (
      <Empty role="alert">
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconAlertCircle />
          </Empty.Media>
          <Empty.Title>Хаалтыг нээж чадсангүй</Empty.Title>
          <Empty.Description>{error.message}</Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button onClick={() => void refetch()}>Дахин оролдох</Button>
        </Empty.Content>
      </Empty>
    );

  if (!cover) return <PanelLoading />;

  return <CoverForm key={cover.id} cover={cover} isPage={isPage} onDone={onDone} />;
};

export const CoverRecordBody = ({
  id,
  isPage,
  onDone,
}: {
  id: string;
  isPage: boolean;
  onDone: () => void;
}) => (id === NEW_COVER ? <NewCover /> : <CoverBody id={id} isPage={isPage} onDone={onDone} />);

export const useCoverTitle = (id: string) => {
  const isNew = id === NEW_COVER;

  const { data: cover } = useQuery({
    ...orpc.covers.detail.queryOptions({ input: { id } }),
    enabled: !isNew,
    retry: retryUnlessMissing,
  });

  let title = 'Хаалт';

  if (isNew) title = 'Шинэ хаалт';
  else if (cover) title = `Хаалт · ${formatDate(cover.endAt)}`;

  return { title, status: cover && <CoverStatusBadge status={cover.status} /> };
};

export const CoverPanel = ({ id, onClose }: { id: string; onClose: () => void }) => {
  const { title, status } = useCoverTitle(id);

  return (
    <>
      <SidePanelHeader icon={IconClockCheck} title={title} actions={status} onClose={onClose} />
      <CoverRecordBody id={id} isPage={false} onDone={onClose} />
    </>
  );
};
