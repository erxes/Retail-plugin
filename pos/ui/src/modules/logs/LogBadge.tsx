import { Badge } from 'erxes-ui';
import { ORDER_LOG_ACTIONS, ORDER_LOG_SOURCES, type OrderLog } from './orderLogUtils';

export const SourceBadge = ({ log }: { log: OrderLog }) => {
  const { tone, label } = ORDER_LOG_SOURCES[log.source];

  return <Badge variant={tone}>{label}</Badge>;
};

export const ActionBadge = ({ log }: { log: OrderLog }) => {
  const { tone, label } = ORDER_LOG_ACTIONS[log.action];

  return <Badge variant={tone}>{label}</Badge>;
};
