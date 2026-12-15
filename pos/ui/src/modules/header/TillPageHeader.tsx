import { AppBreadcrumb, type Crumb, PageHeader } from 'erxes-ui';
import type { ReactNode } from 'react';
import { HeaderLogo } from './HeaderLogo';
import { TillUser } from './TillUser';

export const TillPageHeader = ({
  items,
  toolbar,
  hideUser,
  children,
}: {
  items: Crumb[];
  toolbar?: ReactNode;
  hideUser?: boolean;
  children?: ReactNode;
}) => (
  <PageHeader className="print:hidden">
    <PageHeader.Start variant="flush">
      <HeaderLogo />
      {items.length > 0 && <AppBreadcrumb items={items} />}
    </PageHeader.Start>
    {toolbar && (
      <div className="flex min-w-0 flex-auto items-center gap-2 overflow-hidden">{toolbar}</div>
    )}
    <PageHeader.End>
      {children}
      {!hideUser && <TillUser />}
    </PageHeader.End>
  </PageHeader>
);
