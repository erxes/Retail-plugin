import { toast, useConfirm } from 'erxes-ui';
import { useAtomValue } from 'jotai';
import { tillAppAtom, updateAtom } from '@/store/device.store';

/** What installing means for whoever is selling: Windows opens the app anew, Android asks to install a file. */
const WHAT_HAPPENS = {
  android:
    'Хөтөч нээгдэж, шинэ хувилбарын файлыг татна. Татаж дууссаны дараа файлаа нээж суулгана уу.',
  other: 'Апп хаагдаад шинэ хувилбараараа дахин нээгдэнэ.',
};

const KEPT = 'Сагс, борлуулалт хэвээр үлдэнэ.';

/** The update of the app ready to install, and its installing, once the cashier says so. */
export const useInstallUpdate = () => {
  const app = useAtomValue(tillAppAtom);
  const version = useAtomValue(updateAtom);
  const { confirm } = useConfirm();

  const install = () => {
    const updates = app?.updates;

    if (!app || !updates) return;

    const what = app.platform === 'android' ? WHAT_HAPPENS.android : WHAT_HAPPENS.other;

    void confirm({
      message: `erxes POS ${version ?? ''} хувилбарт шилжих үү?`,
      options: { description: `${what} ${KEPT}`, okLabel: 'Шинэчлэх', cancelLabel: 'Дараа' },
    })
      .then(() => updates.install())
      .catch(() =>
        toast({
          variant: 'destructive',
          title: 'Шинэчилж чадсангүй',
          description: 'Интернэтээ шалгаад дахин оролдоно уу.',
        }),
      );
  };

  return { version, install };
};
