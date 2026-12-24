import { AppBreadcrumb, AppLayout, PageContainer, PageHeader, ScrollArea } from 'erxes-ui';
import type { ReactNode } from 'react';
import { AppearanceSettings } from './AppearanceSettings';
import { DeviceSettings } from './DeviceSettings';
import { GolomtConfig } from './GolomtConfig';
import { ProfileSettings } from './ProfileSettings';
import { SettingsNavigation } from './SettingsNavigation';
import { SyncSettings } from './SyncSettings';
import { type SettingsSectionKey, useSettingsSections } from './useSettingsSections';

const SECTION_CONTENT: Record<SettingsSectionKey, () => ReactNode> = {
  profile: () => <ProfileSettings />,
  device: () => <DeviceSettings />,
  appearance: () => <AppearanceSettings />,
  terminal: () => <GolomtConfig />,
  sync: () => <SyncSettings />,
};

export const SettingsPage = () => {
  const { active } = useSettingsSections();

  return (
    <AppLayout id="till-settings" title="Тохиргоо" sidebar={<SettingsNavigation />}>
      <PageContainer>
        <PageHeader>
          <PageHeader.Start>
            <AppBreadcrumb items={[{ label: active.label, icon: active.icon }]} />
          </PageHeader.Start>
        </PageHeader>
        <ScrollArea className="min-h-0 flex-1" fitWidth>
          <div className="mx-auto flex w-full max-w-2xl flex-col gap-4 p-6 max-sm:p-3">
            {SECTION_CONTENT[active.value]()}
          </div>
        </ScrollArea>
      </PageContainer>
    </AppLayout>
  );
};
