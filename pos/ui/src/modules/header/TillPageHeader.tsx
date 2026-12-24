import { AppBreadcrumb, type Crumb, PageHeader } from 'erxes-ui';
import type { ReactNode } from 'react';
import { HeaderLogo } from './HeaderLogo';
import { TillUser } from './TillUser';
import { UpdateButton } from './UpdateButton';

export const TillPageHeader = ({
  items,
  toolbar,
  children,
}: {
  items: Crumb[];
  toolbar?: ReactNode;
  children?: ReactNode;
}) => (
  // A handheld's row holds the menu, the page's name, how the till stands and the cashier.
  <PageHeader className="gap-2 sm:gap-8 print:hidden">
    <PageHeader.Start variant="flush">
      <HeaderLogo />
      {items.length > 0 && <AppBreadcrumb items={items} />}
    </PageHeader.Start>
    {toolbar && (
      <div className="flex min-w-0 flex-auto items-center gap-2 overflow-hidden">{toolbar}</div>
    )}
    <PageHeader.End className="ml-auto flex-none gap-1 sm:gap-3">
      {children}
      <UpdateButton />
      <TillUser />
    </PageHeader.End>
  </PageHeader>
);
