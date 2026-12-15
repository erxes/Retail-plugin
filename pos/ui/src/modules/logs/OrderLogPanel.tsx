import {
  IconCircleDot,
  IconClock,
  IconHash,
  IconHistory,
  IconInfoCircle,
  IconPackage,
  IconReceipt,
  IconStack2,
  IconUser,
} from '@tabler/icons-react';
import { format } from 'date-fns';
import { PanelSection } from 'erxes-ui';
import {
  ReadField,
  SidePanelHeader,
  type SidePanelTab,
  SidePanelTabs,
} from '@/modules/records/SidePanel';
import { ActionBadge, SourceBadge } from './LogBadge';
import { FieldChanges, ItemChanges } from './LogChangeViews';
import { itemChanges, logReference, logTarget, type OrderLog } from './orderLogUtils';
import { useUserLabel } from './useUserLabel';

const LogDetail = ({ log }: { log: OrderLog }) => {
  const userLabel = useUserLabel();

  return (
    <>
      <PanelSection title="Ерөнхий">
        <ReadField icon={IconHash} label="Объект">
          <span className="tabular-nums">{logTarget(log)}</span>
        </ReadField>
        <ReadField icon={IconReceipt} label="Дугаар">
          <span className="break-all tabular-nums">{logReference(log)}</span>
        </ReadField>
        <ReadField icon={IconStack2} label="Эх үүсвэр">
          <SourceBadge log={log} />
        </ReadField>
        <ReadField icon={IconCircleDot} label="Үйлдэл">
          <ActionBadge log={log} />
        </ReadField>
        <ReadField icon={IconUser} label="Хэрэглэгч">
          {userLabel(log.userId)}
        </ReadField>
        <ReadField icon={IconClock} label="Хэзээ">
          <span className="tabular-nums">{format(log.occurredAt, 'yyyy.MM.dd HH:mm:ss')}</span>
        </ReadField>
      </PanelSection>
      <FieldChanges log={log} />
    </>
  );
};

export const OrderLogPanel = ({ log, onClose }: { log: OrderLog; onClose: () => void }) => {
  const items = itemChanges(log);

  const tabs: SidePanelTab[] = [
    {
      value: 'detail',
      label: 'Дэлгэрэнгүй',
      icon: IconInfoCircle,
      content: <LogDetail log={log} />,
    },
    ...(items
      ? [
          {
            value: 'items',
            label: 'Бараа',
            icon: IconPackage,
            count: items.after.length,
            content: <ItemChanges items={items} />,
          },
        ]
      : []),
  ];

  return (
    <>
      <SidePanelHeader
        icon={IconHistory}
        title={<span className="truncate tabular-nums">{logTarget(log)}</span>}
        actions={<ActionBadge log={log} />}
        onClose={onClose}
      />
      <SidePanelTabs tabs={tabs} />
    </>
  );
};
