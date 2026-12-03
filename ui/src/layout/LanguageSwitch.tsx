import { IconLanguage } from '@tabler/icons-react';
import { LANGUAGES, ToggleGroup } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

export const LanguageSwitch = () => {
  const { t, i18n } = useTranslation('retail');
  const current = LANGUAGES.find((language) => i18n.language.startsWith(language.code));

  return (
    <div className="flex h-8 items-center gap-2 px-2 text-xs text-muted-foreground">
      <IconLanguage className="size-4" />
      <span className="flex-1">{t('language', 'Language')}</span>
      <ToggleGroup
        variant="outline"
        size="sm"
        value={current ? [current.code] : []}
        onValueChange={([next]) => {
          const picked = LANGUAGES.find((language) => language.code === next);

          if (picked) void i18n.changeLanguage(picked.code);
        }}
      >
        {LANGUAGES.map((language) => (
          <ToggleGroup.Item key={language.code} value={language.code} aria-label={language.label}>
            {language.code.toUpperCase()}
          </ToggleGroup.Item>
        ))}
      </ToggleGroup>
    </div>
  );
};
