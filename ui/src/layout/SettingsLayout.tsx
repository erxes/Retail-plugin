import {
  IconCashRegister,
  IconChevronLeft,
  IconFileInvoice,
  IconSettings,
  IconStar,
} from '@tabler/icons-react';
import { AppLayout, NavigationMenuLinkItem, Sidebar } from 'erxes-ui';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { PLUGIN } from '~/orpc.ts';
import { paths } from './paths.ts';

/**
 * Retail's settings have the sidebar to themselves, as core's own Settings: the way back pinned
 * on top, then each settings page.
 */
export const SettingsLayout = ({ children }: { children: ReactNode }) => {
  const { t } = useTranslation('retail');

  const pages = [
    { to: paths.settings, icon: IconSettings, name: t('b2b-settings', 'B2B settings') },
    { to: paths.loyaltySettings, icon: IconStar, name: t('loyalty-points', 'Loyalty points') },
    { to: paths.ebarimtSettings, icon: IconFileInvoice, name: t('ebarimt', 'eBarimt') },
    { to: paths.posSettings, icon: IconCashRegister, name: t('pos-settings', 'Tills (POS)') },
  ];

  return (
    <AppLayout
      id={`${PLUGIN}:settings`}
      title={t('settings', 'Settings')}
      sidebar={
        <>
          <Sidebar.Header variant="sticky">
            <Sidebar.Menu>
              <Sidebar.MenuItem>
                <Sidebar.MenuButton render={<Link to={paths.dashboard} />}>
                  <IconChevronLeft />
                  <span>{t('back-to-retail', 'Back to Retail')}</span>
                </Sidebar.MenuButton>
              </Sidebar.MenuItem>
            </Sidebar.Menu>
          </Sidebar.Header>
          <Sidebar.Group variant="compact">
            <Sidebar.GroupContent>
              <Sidebar.Menu>
                {pages.map((page) => (
                  <NavigationMenuLinkItem
                    key={page.to}
                    to={page.to}
                    icon={page.icon}
                    name={page.name}
                    label={<span className="min-w-0 flex-1 truncate">{page.name}</span>}
                  />
                ))}
              </Sidebar.Menu>
            </Sidebar.GroupContent>
          </Sidebar.Group>
        </>
      }
    >
      {children}
    </AppLayout>
  );
};
