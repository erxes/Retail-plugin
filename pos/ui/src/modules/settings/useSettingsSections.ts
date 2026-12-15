import { IconCreditCard, IconPalette, IconRefresh, IconUser, type Icon } from '@tabler/icons-react';
import { useSearchParams } from 'react-router';
import { useConfig } from '@/hooks/useConfig';

export type SettingsSectionKey = 'profile' | 'appearance' | 'terminal' | 'sync';

interface SettingsSectionItem {
  value: SettingsSectionKey;
  label: string;
  icon: Icon;
  group: 'pos' | 'data';
}

export const SETTINGS_GROUPS: Record<SettingsSectionItem['group'], string> = {
  pos: 'Касс',
  data: 'Өгөгдөл',
};

const PROFILE: SettingsSectionItem = {
  value: 'profile',
  group: 'pos',
  label: 'Профайл',
  icon: IconUser,
};

const SECTIONS: SettingsSectionItem[] = [
  PROFILE,
  { value: 'appearance', group: 'pos', label: 'Харагдах байдал', icon: IconPalette },
  { value: 'terminal', group: 'data', label: 'Картын терминал', icon: IconCreditCard },
  { value: 'sync', group: 'data', label: 'Синк ба өгөгдөл', icon: IconRefresh },
];

export const useSettingsSections = () => {
  const { config } = useConfig();
  const [params, setParams] = useSearchParams();
  const hasTerminal = config.pos.paymentTypes.some((one) => one.type === 'golomtCard');

  const sections = SECTIONS.filter((item) => item.value !== 'terminal' || hasTerminal);

  const active = sections.find((item) => item.value === params.get('section')) ?? PROFILE;

  const setSection = (value: SettingsSectionKey) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('section', value);

        return next;
      },
      { replace: true },
    );

  return { sections, active, setSection };
};
