import { Button, Switch } from 'erxes-ui';
import type { ReactNode } from 'react';
import { type Control, Controller, type FieldValues, type Path } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

export const SettingsCard = ({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) => (
  <section className="space-y-4 rounded-lg border bg-background p-5">
    <div>
      <h2 className="text-base font-semibold">{title}</h2>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
    {children}
  </section>
);

export const SettingSwitch = <T extends FieldValues>({
  control,
  name,
  label,
  hint,
  disabled,
}: {
  control: Control<T>;
  name: Path<T>;
  label: string;
  hint: string;
  disabled: boolean;
}) => (
  <Controller
    control={control}
    name={name}
    render={({ field }) => (
      <div className="flex items-start gap-3">
        <Switch
          id={`setting-${name}`}
          checked={field.value === true}
          disabled={disabled}
          onCheckedChange={(checked) => field.onChange(checked)}
        />
        <label htmlFor={`setting-${name}`} className="flex flex-col gap-0.5">
          <span className="text-sm font-medium">{label}</span>
          <span className="text-sm text-muted-foreground">{hint}</span>
        </label>
      </div>
    )}
  />
);

export const SaveBar = ({
  dirty,
  disabled,
  onDiscard,
}: {
  dirty: boolean;
  disabled: boolean;
  onDiscard: () => void;
}) => {
  const { t } = useTranslation('retail');

  return (
    <div className="sticky bottom-0 flex justify-end gap-2 border-t bg-background/95 py-3 backdrop-blur">
      <Button type="button" variant="ghost" disabled={!dirty} onClick={onDiscard}>
        {t('discard', 'Discard')}
      </Button>
      <Button type="submit" disabled={disabled}>
        {t('save', 'Save')}
      </Button>
    </div>
  );
};
