import { contactQueries, memberQueries } from '@erxes/core-contract/client';
import { IconCalendar, IconListCheck } from '@tabler/icons-react';
import { Board, ContactLink, MemberInline, useFormat, useOpenRecord } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import {
  CARD_DAY,
  CardFact,
  CardFacts,
  CardHead,
  CardLine,
  StatusBoard,
  StatusColumn,
  type StatusMove,
} from '~/components/StatusBoard.tsx';
import {
  STORE_VISIT_TYPE,
  type StoreVisit,
  useVisits,
  VISIT_STATUS_INFO,
  VISIT_STATUSES,
  type VisitStatus,
} from './useVisits.tsx';
import { useVisitSteps } from './useVisitSteps.ts';

export const VISITS_DISPLAY = 'retail-store-visits';

const COLORS: Record<VisitStatus, string> = {
  planned: '#64748b',
  in_progress: '#3b82f6',
  done: '#22c55e',
  missed: '#f59e0b',
};

type Row = Omit<StoreVisit, 'checks'>;

const VisitCard = ({ item: visit }: { item: Row }) => {
  const { open } = useOpenRecord();
  const { date } = useFormat();

  return (
    <Board.Card
      id={visit.id}
      title={date(visit.plannedAt)}
      onOpen={() => open({ contentType: STORE_VISIT_TYPE, contentId: visit.id })}
    >
      <CardHead
        name={
          <ContactLink
            contentType="core:company"
            contentId={visit.storeId}
            contacts={contactQueries}
          />
        }
      />
      <CardLine>
        <MemberInline memberId={visit.assignedTo} members={memberQueries} />
      </CardLine>
      <CardFacts>
        <CardFact icon={IconCalendar}>{date(visit.plannedAt, CARD_DAY)}</CardFact>
        <CardFact icon={IconListCheck}>
          {visit.checksDone}/{visit.checksTotal}
        </CardFact>
      </CardFacts>
    </Board.Card>
  );
};

const HINTS: Partial<Record<VisitStatus, { key: string; label: string }>> = {
  in_progress: { key: 'hint-check-in', label: 'From Planned: checks in' },
  done: { key: 'hint-complete', label: 'From In progress: completes it' },
  missed: { key: 'hint-miss', label: 'From Planned: marks it missed' },
};

const useStatusTitle = () => {
  const { t } = useTranslation('retail');

  return (id: string) => {
    const status = VISIT_STATUSES.find((one) => one === id);

    return status ? t(VISIT_STATUS_INFO[status].key, VISIT_STATUS_INFO[status].label) : id;
  };
};

const VisitColumn = ({ status }: { status: VisitStatus }) => {
  const { t } = useTranslation('retail');
  const titleOf = useStatusTitle();
  const hint = HINTS[status];

  return (
    <StatusColumn
      id={status}
      title={titleOf(status)}
      hint={hint && t(hint.key, hint.label)}
      color={COLORS[status]}
      empty={t('board-empty', 'Nothing here')}
      query={useVisits(status)}
      Card={VisitCard}
    />
  );
};

export const VisitsBoard = () => {
  const steps = useVisitSteps();
  const titleOf = useStatusTitle();

  const moves: StatusMove<VisitStatus>[] = [
    { from: 'planned', to: 'in_progress', run: steps.checkIn },
    { from: 'planned', to: 'missed', run: steps.miss },
    { from: 'in_progress', to: 'done', run: steps.complete },
  ];

  return (
    <StatusBoard moves={moves} titleOf={titleOf}>
      {VISIT_STATUSES.map((status) => (
        <VisitColumn key={status} status={status} />
      ))}
    </StatusBoard>
  );
};
