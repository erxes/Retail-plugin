import { DatePicker, toIsoDay } from 'erxes-ui';
import { parseAsString, useQueryState, useQueryStates } from 'nuqs';
import { useTranslation } from 'react-i18next';
import { ALL, BranchPicker } from '~/components/BranchPicker.tsx';

const today = () => new Date();

const periodParams = {
  from: parseAsString.withDefault(toIsoDay(new Date(today().getFullYear(), today().getMonth(), 1))),
  to: parseAsString.withDefault(toIsoDay(today())),
};

export const useReportPeriod = () => {
  const [{ from, to }] = useQueryStates(periodParams);
  const [branch] = useQueryState('branch', parseAsString.withDefault(ALL));

  return { from, to, branchId: branch === ALL ? undefined : branch };
};

export const ReportPeriodPickers = () => {
  const [{ from, to }, setPeriod] = useQueryStates(periodParams);
  const [branch, setBranch] = useQueryState('branch', parseAsString.withDefault(ALL));

  return (
    <>
      <PeriodPicker from={from} to={to} onChange={(next) => void setPeriod(next)} />
      <BranchPicker
        value={branch}
        onChange={(next) => void setBranch(next === ALL ? null : next)}
      />
    </>
  );
};

const PeriodPicker = ({
  from,
  to,
  onChange,
}: {
  from: string;
  to: string;
  onChange: (next: { from: string; to: string }) => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <DatePicker
      mode="range"
      className="h-7 w-auto min-w-60"
      aria-label={t('period', 'Period')}
      value={{ from: new Date(`${from}T00:00`), to: new Date(`${to}T00:00`) }}
      onChange={(next) => {
        if (next && 'from' in next && next.from && next.to) {
          onChange({ from: toIsoDay(next.from), to: toIsoDay(next.to) });
        }
      }}
    />
  );
};
