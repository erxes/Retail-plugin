import { ORPCError } from '@orpc/client';
import type { Icon } from '@tabler/icons-react';
import { IconX } from '@tabler/icons-react';
import {
  Button,
  Empty,
  PanelField,
  Resizable,
  ScrollArea,
  Skeleton,
  stored,
  Tabs,
  useMediaQuery,
} from 'erxes-ui';
import { useSetAtom, useStore } from 'jotai';
import { type ReactNode, useState } from 'react';
import { z } from 'zod';

const WIDTH = { min: 320, max: 600, initial: 400 };

const panelWidthAtom = stored({
  key: 'pos_record_panel_width',
  schema: z.number().min(WIDTH.min).max(WIDTH.max),
  initial: WIDTH.initial,
});

export const RecordSplit = ({ children, panel }: { children: ReactNode; panel: ReactNode }) => {
  const narrow = useMediaQuery('(max-width: 767px)');
  const store = useStore();
  const [width] = useState(() => store.get(panelWidthAtom));
  const setWidth = useSetAtom(panelWidthAtom);

  if (narrow && panel)
    return <aside className="flex min-h-0 flex-auto flex-col bg-background">{panel}</aside>;

  return (
    <Resizable.PanelGroup orientation="horizontal" className="min-h-0 flex-auto">
      <Resizable.Panel id="list" minSize={WIDTH.min}>
        {/* A list's empty state is placed in here: never over the record beside it. */}
        <div className="relative flex h-full min-w-0 flex-col overflow-hidden">{children}</div>
      </Resizable.Panel>
      {panel && (
        <>
          <Resizable.Handle />
          <Resizable.Panel
            id="record"
            defaultSize={width}
            minSize={WIDTH.min}
            maxSize={WIDTH.max}
            onResize={(size) => setWidth(Math.round(size.inPixels))}
          >
            <aside className="flex h-full min-h-0 flex-col bg-background">{panel}</aside>
          </Resizable.Panel>
        </>
      )}
    </Resizable.PanelGroup>
  );
};

export const SidePanelHeader = ({
  icon: TitleIcon,
  title,
  actions,
  onClose,
}: {
  icon: Icon;
  title: ReactNode;
  actions?: ReactNode;
  onClose: () => void;
}) => (
  <div className="flex h-11 flex-none items-center gap-2 border-b pl-3 pr-1.5">
    <span className="flex size-7 flex-none items-center justify-center rounded-full bg-muted text-muted-foreground">
      <TitleIcon className="size-4" aria-hidden />
    </span>
    <h2 className="flex min-w-0 flex-1 items-center gap-2 truncate text-sm font-medium">{title}</h2>
    {actions}
    <Button variant="ghost" size="icon" aria-label="Хаах" onClick={onClose}>
      <IconX />
    </Button>
  </div>
);

export type SidePanelTab = {
  value: string;
  label: string;
  icon: Icon;
  count?: number;
  content: ReactNode;
};

export const SidePanelTabStrip = ({ tabs }: { tabs: SidePanelTab[] }) => (
  <div className="scrollbar-hide flex-none overflow-x-auto overflow-y-hidden border-b px-1">
    <Tabs.List variant="flush">
      {tabs.map(({ value, label, icon: TabIcon, count }) => (
        <Tabs.Trigger key={value} value={value} variant="flush" size="sm">
          <TabIcon />
          {label}
          {count !== undefined && (
            <span className="tabular-nums text-muted-foreground">{count}</span>
          )}
        </Tabs.Trigger>
      ))}
    </Tabs.List>
  </div>
);

export const SidePanelTabs = ({ tabs }: { tabs: SidePanelTab[] }) => (
  <Tabs defaultValue={tabs[0]?.value} className="flex min-h-0 flex-1 flex-col">
    <SidePanelTabStrip tabs={tabs} />
    {tabs.map(({ value, content }) => (
      <Tabs.Content key={value} value={value} className="min-h-0 flex-1">
        <ScrollArea className="h-full">{content}</ScrollArea>
      </Tabs.Content>
    ))}
  </Tabs>
);

export const PanelLoading = () => (
  <div className="flex flex-col gap-2 p-3">
    {Array.from({ length: 6 }, (_, index) => (
      <Skeleton key={index} className="h-7 w-full" />
    ))}
  </div>
);

export const PanelEmpty = ({ icon: EmptyIcon, children }: { icon: Icon; children: ReactNode }) => (
  <Empty size="sm">
    <Empty.Header>
      <Empty.Media variant="icon">
        <EmptyIcon />
      </Empty.Media>
      <Empty.Description>{children}</Empty.Description>
    </Empty.Header>
  </Empty>
);

export const ReadField = ({
  label,
  icon,
  children,
}: {
  label: string;
  icon: Icon;
  children: ReactNode;
}) => (
  <PanelField label={label} icon={icon} cell={false}>
    <span className="flex min-h-7 min-w-0 items-center break-words px-2 text-xs">
      {children || '—'}
    </span>
  </PanelField>
);

export const retryUnlessMissing = (failures: number, error: Error) =>
  failures < 3 && !(error instanceof ORPCError && error.code === 'NOT_FOUND');
