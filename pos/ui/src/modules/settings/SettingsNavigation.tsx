import { IconChevronLeft } from '@tabler/icons-react';
import { Sidebar } from 'erxes-ui';
import { Link } from 'react-router';
import { SETTINGS_GROUPS, useSettingsSections } from './useSettingsSections';

const ExitSettings = () => (
  <Sidebar.Header variant="sticky">
    <Sidebar.Menu>
      <Sidebar.MenuItem>
        <Sidebar.MenuButton render={<Link to="/" />}>
          <IconChevronLeft />
          <span>Тохиргооноос гарах</span>
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    </Sidebar.Menu>
  </Sidebar.Header>
);

export const SettingsNavigation = () => {
  const { sections, active, setSection } = useSettingsSections();
  const { setOpenMobile } = Sidebar.useSidebar();

  const groups = Object.entries(SETTINGS_GROUPS).map(([group, label]) => ({
    label,
    items: sections.filter((item) => item.group === group),
  }));

  return (
    <>
      <ExitSettings />
      {groups.map(({ label, items }) => (
        <Sidebar.Group key={label} variant="compact">
          <Sidebar.GroupLabel>{label}</Sidebar.GroupLabel>
          <Sidebar.GroupContent>
            <Sidebar.Menu>
              {items.map((item) => {
                const isActive = item.value === active.value;

                return (
                  <Sidebar.MenuItem key={item.value}>
                    <Sidebar.MenuButton
                      isActive={isActive}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => {
                        setSection(item.value);
                        setOpenMobile(false);
                      }}
                    >
                      <item.icon />
                      <span>{item.label}</span>
                    </Sidebar.MenuButton>
                  </Sidebar.MenuItem>
                );
              })}
            </Sidebar.Menu>
          </Sidebar.GroupContent>
        </Sidebar.Group>
      ))}
    </>
  );
};
