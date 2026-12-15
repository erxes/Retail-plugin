import { IconExternalLink } from '@tabler/icons-react';
import { buttonVariants, Form } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { FetchRemainders } from './FetchRemainders';
import { SettingsRow, SettingsRows } from './SettingsRow';
import { SyncConfig } from './SyncConfig';
import { DeleteOrders, SyncOrders, SyncState } from './SyncOrders';

export const SyncSettings = () => {
  const { config, isAdmin } = useConfig();

  return (
    <>
      <Form.Section
        title="erxes-ээс татах"
        description="erxes дээр өөрчилсөн мэдээллийг энэ касс руу шинэчилнэ"
      >
        <SettingsRows>
          <SettingsRow
            title="ПОС тохиргоо"
            description="Кассын тохиргоо, төлбөрийн төрөл, бараа, ширээ, кассчид"
            control={<SyncConfig variant="outline">Тохиргоо татах</SyncConfig>}
          />
          {config.pos.showRemainder && (
            <SettingsRow
              title="Үлдэгдэл"
              description="Агуулахын барааны үлдэгдэл"
              control={<FetchRemainders />}
            />
          )}
        </SettingsRows>
      </Form.Section>

      <Form.Section title="Захиалга" description="Энэ кассын захиалгыг erxes руу илгээнэ">
        <SettingsRows>
          <SettingsRow
            title="erxes руу илгээх"
            description="Илгээгдээгүй болон татгалзсан захиалгыг одоо илгээнэ"
            control={<SyncOrders />}
          >
            <SyncState />
          </SettingsRow>
          {isAdmin && (
            <SettingsRow
              title="Захиалга цэвэрлэх"
              description="Сонгосон өдрөөс өмнө төлөгдөж erxes-д очсон захиалгыг устгана. Хаалтад тоологдоогүйг үлдээнэ."
              htmlFor="delete-before"
              control={<DeleteOrders />}
            />
          )}
        </SettingsRows>
      </Form.Section>

      <Form.Section title="erxes дээр нээх" description="Энэ ПОС-ын тохиргоо шинэ цонхонд">
        <SettingsRows>
          <SettingsRow
            title="ПОС-ын тохиргоо"
            control={
              <a
                href={config.settingsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ variant: 'outline' })}
              >
                <IconExternalLink aria-hidden />
                Нээх
              </a>
            }
          />
        </SettingsRows>
      </Form.Section>
    </>
  );
};
