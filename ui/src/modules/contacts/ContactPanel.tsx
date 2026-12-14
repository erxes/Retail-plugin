import { IconArchive, IconArchiveOff, IconTrash } from '@tabler/icons-react';
import {
  Badge,
  Button,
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
import { useCan } from '~/components/useCan.ts';
import { CompanyForm, CustomerForm } from './ContactForms.tsx';
import { type ContactKind, useContactSteps } from './useContactSteps.ts';
import { useCompany, useCustomer } from './useContacts.ts';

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

const Failed = ({ error }: { error: Error }) => (
  <p role="alert" className="p-3 text-xs text-destructive">
    {error.message}
  </p>
);

const ContactTitle = ({ name, archived }: { name: string; archived: boolean }) => {
  const { t } = useTranslation('retail');

  return (
    <span className="flex min-w-0 items-center gap-2 truncate">
      <span className="truncate">{name}</span>
      {archived && <Badge variant="secondary">{t('archived', 'Archived')}</Badge>}
    </span>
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
  const { t } = useTranslation('retail');
  const steps = useContactSteps();
  const canManage = useCan()(PERMISSIONS.contactManage);

  if (!canManage) return null;

  return (
    <>
      <Button
        size="icon"
        variant="ghost"
        aria-label={archived ? t('restore', 'Bring back') : t('archive', 'Archive')}
        disabled={steps.pending || !loaded}
        onClick={() => (archived ? steps.restore(kind, id) : steps.archive(kind, id))}
      >
        {archived ? <IconArchiveOff /> : <IconArchive />}
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label={t('delete', 'Delete')}
        disabled={steps.pending}
        onClick={() => steps.remove(kind, id)}
      >
        <IconTrash />
      </Button>
    </>
  );
};

export const CustomerNew = ({ onCreated, onCancel }: TRecordDraftProps) => (
  <CustomerForm onSaved={(customer) => onCreated(customer.id)} onCancel={onCancel} />
);

export const CustomerTitle = ({ contentId }: TRecordSlotProps) => {
  const customer = useCustomer(contentId);

  if (customer.isPending) return <Skeleton className="h-4 w-32" />;

  if (!customer.data) return <span className="truncate">{customer.error?.message}</span>;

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

  if (!company.data) return <span className="truncate">{company.error?.message}</span>;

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
