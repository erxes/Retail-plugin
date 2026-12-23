import {
  type Icon,
  IconBuildingStore,
  IconCalendar,
  IconCategory,
  IconAlertTriangle,
  IconCheck,
  IconTruckDelivery,
  IconTruckLoading,
} from '@tabler/icons-react';
import { Alert, Button, DatePicker, PanelFormRow, Select, SelectCompany } from 'erxes-ui';
import { type Control, Controller } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { contactSearchQueries } from '@/contacts/contactQueries.ts';
import { PlaceSelect } from '~/components/places.tsx';
import { KIND_INFO, STOCK_KINDS, type StockKind } from './kinds.ts';

export interface DocumentValues {
  branchId: string;
  toBranchId: string;
  supplierId: string;
  documentDate: Date;
  note: string;
}

export const KindRow = ({
  kind,
  onChange,
}: {
  kind: StockKind;
  onChange: (kind: StockKind) => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow label={t('kind', 'Kind')} icon={IconCategory} htmlFor="stock-kind">
      <Select<StockKind> value={kind} onValueChange={(value) => value && onChange(value)}>
        <Select.Trigger id="stock-kind" variant="bordered">
          <Select.Value />
        </Select.Trigger>
        <Select.Content>
          {STOCK_KINDS.map((one) => (
            <Select.Item key={one} value={one}>
              {t(KIND_INFO[one].key, KIND_INFO[one].label)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
    </PanelFormRow>
  );
};

const BranchRow = ({
  name,
  label,
  icon,
  control,
}: {
  name: 'branchId' | 'toBranchId';
  label: string;
  icon: Icon;
  control: Control<DocumentValues>;
}) => {
  const { t } = useTranslation('retail');

  return (
    <Controller
      control={control}
      name={name}
      rules={{ required: true }}
      render={({ field, fieldState }) => (
        <PanelFormRow
          label={label}
          icon={icon}
          required
          error={fieldState.error ? t('required', 'Required') : undefined}
        >
          <PlaceSelect
            value={field.value}
            onValueChange={field.onChange}
            mine={name === 'branchId'}
            placeholder={t('pick-place', 'Pick a place')}
          />
        </PanelFormRow>
      )}
    />
  );
};

/** Who a receipt's goods came from. */
const SupplierRow = ({ control }: { control: Control<DocumentValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow
      label={t('supplier', 'Supplier')}
      icon={IconTruckLoading}
      hint={t('supplier-hint', 'Who the goods came from')}
    >
      <Controller
        control={control}
        name="supplierId"
        render={({ field }) => (
          <SelectCompany.Field
            contacts={contactSearchQueries}
            value={field.value}
            onValueChange={(value) => field.onChange(typeof value === 'string' ? value : '')}
            placeholder={t('pick-supplier', 'Pick a supplier')}
          />
        )}
      />
    </PanelFormRow>
  );
};

/** Where the goods move: a transfer from one place to another, a receipt from its supplier. */
export const PlacesRows = ({
  kind,
  control,
}: {
  kind: StockKind;
  control: Control<DocumentValues>;
}) => {
  const { t } = useTranslation('retail');

  return (
    <>
      <BranchRow
        name="branchId"
        label={kind === 'transfer' ? t('from-branch', 'From branch') : t('branch', 'Branch')}
        icon={IconBuildingStore}
        control={control}
      />
      {kind === 'transfer' && (
        <BranchRow
          name="toBranchId"
          label={t('to-branch', 'To branch')}
          icon={IconTruckDelivery}
          control={control}
        />
      )}
      {kind === 'receipt' && <SupplierRow control={control} />}
    </>
  );
};

export const DateRow = ({ control }: { control: Control<DocumentValues> }) => {
  const { t } = useTranslation('retail');

  return (
    <PanelFormRow label={t('date', 'Date')} icon={IconCalendar}>
      <Controller
        control={control}
        name="documentDate"
        render={({ field }) => (
          <DatePicker
            mode="single"
            variant="ghost"
            value={field.value}
            clearable={false}
            onChange={(next) => next instanceof Date && field.onChange(next)}
          />
        )}
      />
    </PanelFormRow>
  );
};

/** What a draft is, in one line, and the step that makes it count. */
export const PostBox = ({ pending, onPost }: { pending: boolean; onPost: () => void }) => {
  const { t } = useTranslation('retail');

  return (
    <Alert variant="warning" className="mt-2">
      <IconAlertTriangle />
      <Alert.Title>{t('draft-moves-nothing', 'A draft: stock has not changed yet')}</Alert.Title>
      <Alert.Description>
        {t('draft-moves-nothing-hint', 'Check the numbers, then post it: the stock changes then.')}
        <Button type="button" className="mt-1" disabled={pending} onClick={onPost}>
          <IconCheck />
          {t('save-and-post', 'Post')}
        </Button>
      </Alert.Description>
    </Alert>
  );
};
