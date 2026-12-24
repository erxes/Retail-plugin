import type { ReactNode } from 'react';

export const SettingsRow = ({
  title,
  description,
  htmlFor,
  control,
  children,
}: {
  title: string;
  description?: string;
  htmlFor?: string;
  control?: ReactNode;
  children?: ReactNode;
}) => (
  <div className="flex flex-col gap-3 py-3">
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <label htmlFor={htmlFor} className="min-w-40 flex-1">
        <span className="block text-sm font-medium">{title}</span>
        {description && <span className="block text-xs text-muted-foreground">{description}</span>}
      </label>
      {Boolean(control) && (
        <div className="flex max-w-full flex-wrap items-center gap-2">{control}</div>
      )}
    </div>
    {children}
  </div>
);

export const SettingsRows = ({ children }: { children: ReactNode }) => (
  <div className="-my-3 divide-y">{children}</div>
);
