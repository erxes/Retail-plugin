import { IconDownload } from '@tabler/icons-react';
import { Button } from 'erxes-ui';
import { useInstallUpdate } from '@/modules/settings/useInstallUpdate';

/** There is a newer version of the app: quiet, for when the cashier has a moment. */
export const UpdateButton = () => {
  const { version, install } = useInstallUpdate();

  if (!version) return null;

  return (
    <Button
      variant="ghost"
      tone="muted"
      className="flex-none"
      title={`erxes POS ${version} бэлэн боллоо`}
      aria-label="Аппыг шинэчлэх"
      onClick={install}
    >
      <IconDownload />
      <span className="hidden md:inline">Шинэчлэх</span>
    </Button>
  );
};
