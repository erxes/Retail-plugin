import {
  Badge,
  companyTitle,
  customerTitle,
  PanelField,
  PanelSection,
  Skeleton,
  Spinner,
  type TRecordDraftProps,
  type TRecordSlotProps,
  useFormat,
} from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { RecordTitle } from '~/components/RecordTitle.tsx';
import { PanelActions, useRecordActions } from '~/components/PanelActions.tsx';
import { useCan } from '~/components/useCan.ts';
import { CompanyForm, CustomerForm } from './ContactForms.tsx';
import { type ContactKind, useContactSteps } from './useContactSteps.ts';
import { useCompany, useCustomer } from './useContacts.ts';
import { LoadError, NotLoaded } from '~/components/LoadError.tsx';

const RecordSection = ({ record }: { record: { createdAt: Date; updatedAt: Date } }) => {
  const { t } = useTranslation('retail');
  const { dateTime } = useFormat();

  return (
    <PanelSection title={t('record', 'Record')}>
      <PanelField label={t('created', 'Created')}>
        <span className="px-2 text-xs">{dateTime(record.createdAt)}</span>
      </PanelField>
      <PanelField label={t('updated', 'Updated')}>
        <span className="px-2 text-xs">{dateTime(record.updatedAt)}</span>
      </PanelField>
    </PanelSection>
  );
};

const Failed = ({ error }: { error: Error }) => <LoadError error={error} className="p-3" />;

const ContactTitle = ({ name, archived }: { name: string; archived: boolean }) => {
  const { t } = useTranslation('retail');

  return (
    <RecordTitle name={name}>
      {archived && <Badge variant="secondary">{t('archived', 'Archived')}</Badge>}
    </RecordTitle>
  );
};

const ContactActions = ({
  kind,
  id,
  archived,
  loaded,
}: {
  kind: ContactKind;
  id: string;
  archived: boolean;
  loaded: boolean;
}) => {
  const steps = useContactSteps();
  const { archive, remove } = useRecordActions();

  if (!useCan()(PERMISSIONS.contactManage)) return null;

  return (
    <PanelActions
      actions={[
        archive(
          archived,
          () => (archived ? steps.restore(kind, id) : steps.archive(kind, id)),
          steps.pending || !loaded,
        ),
        remove(() => steps.remove(kind, id), steps.pending),
      ]}
    />
  );
};

export const CustomerNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <CustomerForm onSaved={(customer) => onCreated(customer.id)} onCancel={onCancel} />
);

export const CustomerTitle = ({ contentId }: TRecordSlotProps) => {
  const customer = useCustomer(contentId);

  if (customer.isPending) return <Skeleton className="h-4 w-32" />;

  if (!customer.data) return customer.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <ContactTitle
      name={customerTitle(customer.data)}
      archived={customer.data.status === 'archived'}
    />
  );
};

export const CustomerDetail = ({ contentId }: TRecordSlotProps) => {
  const customer = useCustomer(contentId);

  if (customer.isPending) return <Spinner area="lg" />;

  if (customer.isError) return <Failed error={customer.error} />;

  return (
    <CustomerForm
      key={customer.data.updatedAt.toISOString()}
      customer={customer.data}
      before={<RecordSection record={customer.data} />}
    />
  );
};

export const CustomerActions = ({ contentId }: TRecordSlotProps) => {
  const customer = useCustomer(contentId);

  return (
    <ContactActions
      kind="customer"
      id={contentId}
      archived={customer.data?.status === 'archived'}
      loaded={customer.data !== undefined}
    />
  );
};

export const CompanyNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <CompanyForm onSaved={(company) => onCreated(company.id)} onCancel={onCancel} />
);

export const CompanyTitle = ({ contentId }: TRecordSlotProps) => {
  const company = useCompany(contentId);

  if (company.isPending) return <Skeleton className="h-4 w-32" />;

  if (!company.data) return company.error ? <NotLoaded /> : <span className="truncate" />;

  return (
    <ContactTitle name={companyTitle(company.data)} archived={company.data.status === 'archived'} />
  );
};

export const CompanyDetail = ({ contentId }: TRecordSlotProps) => {
  const company = useCompany(contentId);

  if (company.isPending) return <Spinner area="lg" />;

  if (company.isError) return <Failed error={company.error} />;

  return (
    <CompanyForm
      key={company.data.updatedAt.toISOString()}
      company={company.data}
      before={<RecordSection record={company.data} />}
    />
  );
};

export const CompanyActions = ({ contentId }: TRecordSlotProps) => {
  const company = useCompany(contentId);

  return (
    <ContactActions
      kind="company"
      id={contentId}
      archived={company.data?.status === 'archived'}
      loaded={company.data !== undefined}
    />
  );
};
