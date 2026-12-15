import {
  IconChartBar,
  IconClock,
  IconFileText,
  IconHistory,
  IconSettings,
  IconShoppingCart,
} from '@tabler/icons-react';
import { AppLayout, AppLayoutFooterLink, cn, NavigationMenuLinkItem, Sidebar } from 'erxes-ui';
import type { ElementType, ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useConfig } from '@/hooks/useConfig';

interface Item {
  to: string;
  icon: ElementType;
  name: string;
}

const useMenu = (): Item[] => {
  const { config, isAdmin } = useConfig();
  const seeReport = isAdmin || Boolean(config.pos.permissionConfig.cashiers?.seeReport);

  return [
    { to: '/history', icon: IconHistory, name: 'Захиалгын түүх' },
    ...(isAdmin ? [{ to: '/order-logs', icon: IconFileText, name: 'Өөрчлөлтийн лог' }] : []),
    { to: '/cover', icon: IconClock, name: 'Хаалт' },
    ...(seeReport ? [{ to: '/report', icon: IconChartBar, name: 'Тайлан' }] : []),
  ];
};

const SalesLink = ({ onNavigate }: { onNavigate: () => void }) => {
  const isActive = useLocation().pathname === '/';

  return (
    <Sidebar.MenuItem>
      <Sidebar.MenuButton
        isActive={isActive}
        aria-current={isActive ? 'page' : undefined}
        render={<Link to="/" />}
        onClick={onNavigate}
      >
        <IconShoppingCart
          className={cn('text-accent-foreground', isActive && 'text-primary-text')}
        />
        <span className="min-w-0 flex-1 truncate">Борлуулалт</span>
      </Sidebar.MenuButton>
    </Sidebar.MenuItem>
  );
};

const TillNavigation = () => {
  const { setOpenMobile } = Sidebar.useSidebar();
  const items = useMenu();
  const close = () => setOpenMobile(false);

  return (
    <Sidebar.Group>
      <Sidebar.GroupContent>
        <Sidebar.Menu>
          <SalesLink onNavigate={close} />
          {items.map((item) => (
            <NavigationMenuLinkItem
              key={item.to}
              {...item}
              label={<span className="min-w-0 flex-1 truncate">{item.name}</span>}
              onClick={close}
            />
          ))}
        </Sidebar.Menu>
      </Sidebar.GroupContent>
    </Sidebar.Group>
  );
};

export const TillLayout = ({ children }: { children: ReactNode }) => {
  const { config } = useConfig();

  return (
    <div className="flex h-screen flex-col">
      <AppLayout
        id="till"
        title={config.pos.name}
        sidebar={<TillNavigation />}
        footer={<AppLayoutFooterLink to="/settings" name="Тохиргоо" icon={IconSettings} />}
      >
        {children}
      </AppLayout>
    </div>
  );
};
