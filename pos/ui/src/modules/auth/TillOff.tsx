import { IconRefresh, IconServerOff } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Button, Empty, Spinner } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { tablet } from '@/device/findTillApp';
import { whyHubStopped } from '@/lib/hubError';
import { orpc } from '@/lib/orpc';
import { configsErrorAtom } from '@/store/config.store';
import { onTillAtom } from '@/store/device.store';

const HERE =
  'Дахин оролдоно уу. Болохгүй бол аппыг хаагаад дахин нээнэ үү. Хийсэн борлуулалт энэ төхөөрөмж дээр хадгалагдсан хэвээр.';

const THERE =
  'Кассын компьютер асаалттай, erxes POS апп нь нээлттэй, энэ төхөөрөмж нэг сүлжээнд байгаа эсэхийг шалгаад дахин оролдоно уу.';

/** Nothing answers the till: what to do, and why for whoever helps. */
export const TillOff = () => {
  const onTill = useAtomValue(onTillAtom);
  const why = whyHubStopped(useAtomValue(configsErrorAtom));
  const retry = useQuery({ ...orpc.configs.list.queryOptions(), enabled: false });

  const again = () => {
    // A hub the page runs itself starts again only with the page.
    if (tablet()) window.location.reload();
    else void retry.refetch();
  };

  return (
    <main className="flex h-screen bg-muted p-4">
      <Empty role="alert">
        <Empty.Header>
          <Empty.Media variant="icon">
            <IconServerOff />
          </Empty.Media>
          <Empty.Title>Касс хариу өгөхгүй байна</Empty.Title>
          <Empty.Description>{onTill ? HERE : THERE}</Empty.Description>
        </Empty.Header>
        <Empty.Content>
          <Button size="lg" className="h-11" disabled={retry.isFetching} onClick={again}>
            {retry.isFetching ? <Spinner size="sm" /> : <IconRefresh />}
            Дахин оролдох
          </Button>
          {why && <p className="text-xs break-words text-muted-foreground">Шалтгаан: {why}</p>}
        </Empty.Content>
      </Empty>
    </main>
  );
};
