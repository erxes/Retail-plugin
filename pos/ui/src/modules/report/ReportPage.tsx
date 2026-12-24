import { IconChartBar, IconFileAlert, IconReceipt, IconShieldX } from '@tabler/icons-react';
import { skipToken, useQuery } from '@tanstack/react-query';
import { Empty, PageContainer, Skeleton } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useConfig } from '@/hooks/useConfig';
import { orpc } from '@/lib/orpc';
import { TillPageHeader } from '@/modules/header/TillPageHeader';
import type { ReportPart } from '@/lib/types';
import { useReportRequest } from './reportFilter';
import { ReportFilters } from './ReportFilters';
import { ReportReceipt } from './ReportReceipt';
import { ReportSummary } from './ReportSummary';

const Notice = ({ icon, title, text }: { icon: ReactNode; title: string; text: string }) => (
  <Empty role="status">
    <Empty.Header>
      <Empty.Media variant="icon">{icon}</Empty.Media>
      <Empty.Title>{title}</Empty.Title>
      <Empty.Description>{text}</Empty.Description>
    </Empty.Header>
  </Empty>
);

const ReportSkeleton = () => (
  <div
    role="status"
    aria-label="Тайлан бэлдэж байна"
    className="@container mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-6"
  >
    <div className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
      {Array.from({ length: 4 }, (_, index) => (
        <Skeleton key={index} radius="lg" className="h-20" />
      ))}
    </div>
    <div className="grid gap-4 @2xl:grid-cols-2">
      <Skeleton radius="lg" className="h-40" />
      <Skeleton radius="lg" className="h-40" />
    </div>
    <Skeleton radius="lg" className="h-56" />
  </div>
);

const ReceiptAside = ({ report, from, to }: { report: ReportPart[]; from: Date; to: Date }) => (
  <aside className="flex flex-none flex-col border-t bg-sidebar xl:w-88 xl:overflow-y-auto xl:border-t-0 xl:border-l">
    <div className="flex h-10 flex-none items-center gap-2 border-b px-3 text-sm font-medium">
      <IconReceipt className="size-4 text-muted-foreground" aria-hidden />
      Хэвлэх баримт
    </div>
    <div className="flex justify-center p-3">
      <ReportReceipt report={report} from={from} to={to} />
    </div>
  </aside>
);

const Report = () => {
  const request = useReportRequest();

  const report = useQuery(
    orpc.report.daily.queryOptions({
      input:
        request.error === undefined
          ? {
              userIds: request.userIds,
              dateType: request.dateType,
              from: request.from,
              to: request.to,
            }
          : skipToken,
    }),
  );

  const main = () => {
    if (request.error !== undefined)
      return (
        <Notice icon={<IconFileAlert />} title="Тайлан гаргах боломжгүй" text={request.error} />
      );

    if (report.error)
      return (
        <Notice
          icon={<IconFileAlert />}
          title="Тайлан ачаалагдсангүй"
          text={`${report.error.message}. Шүүлтүүрээ өөрчлөх эсвэл «Шинэчлэх» дарж дахин оролдоно уу.`}
        />
      );

    if (!report.data) return <ReportSkeleton />;

    return (
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4 px-6 py-6">
        <ReportSummary report={report.data} />
      </div>
    );
  };

  return (
    <>
      <ReportFilters loading={report.isFetching} onRefresh={() => void report.refetch()} />
      <div className="flex min-h-0 min-w-0 flex-auto flex-col overflow-y-auto xl:flex-row xl:overflow-hidden">
        <main className="flex min-w-0 flex-auto flex-col xl:overflow-y-auto">{main()}</main>
        {request.error === undefined && report.data && (
          <ReceiptAside report={report.data} from={request.from} to={request.to} />
        )}
      </div>
    </>
  );
};

export const ReportPage = () => {
  const { config, isAdmin } = useConfig();
  const allowed = isAdmin || Boolean(config.pos.permissionConfig.cashiers?.seeReport);

  return (
    <PageContainer>
      <TillPageHeader items={[{ label: 'Тайлан', icon: IconChartBar, to: '/report' }]} />
      {allowed ? (
        <Report />
      ) : (
        <Notice
          icon={<IconShieldX />}
          title="Хандах эрхгүй"
          text="Тайлан харах эрхийг админаас авна уу."
        />
      )}
    </PageContainer>
  );
};
