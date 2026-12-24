import { IconUserPlus } from '@tabler/icons-react';
import { Alert } from 'erxes-ui';
import { SyncConfig } from '@/modules/settings/SyncConfig';

/** In place of the sign-in while no one can: what a manager still has to fill in in erxes. */
export const NoCashiers = () => (
  <>
    <Alert>
      <IconUserPlus aria-hidden />
      <Alert.Title>Энэ кассанд нэвтрэх хүн алга</Alert.Title>
      <Alert.Description>
        <p>erxes-ийн «Агуулах, дэлгүүр» хуудаснаас дэлгүүрийнхээ картыг нээж, «Касс» хэсэгт:</p>
        <ol className="list-decimal space-y-1 pl-4">
          <li>«Кассанд ажиллах хүмүүс» дээр кассчид, админаа сонгоно</li>
          <li>«Кассын нууц үг» дээр хүн бүрд нь нууц үг өгнө</li>
        </ol>
        <p>Хадгалсны дараа «Тохиргоо татах» дарна уу.</p>
      </Alert.Description>
    </Alert>
    <SyncConfig size="lg">Тохиргоо татах</SyncConfig>
  </>
);
