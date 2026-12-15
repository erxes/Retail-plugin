import { ChooseConfig } from './chooseConfig';
import { AuthShell } from './components/AuthShell';
import { ClearSessionButton } from './components/clearSessionButton';
import { LoginContainer } from './login';

export const LoginPage = () => (
  <AuthShell
    title="Тавтай морил"
    description="Үргэлжлүүлэхийн тулд нэвтэрнэ үү"
    action={<ClearSessionButton />}
  >
    <ChooseConfig />
    <LoginContainer />
  </AuthShell>
);
