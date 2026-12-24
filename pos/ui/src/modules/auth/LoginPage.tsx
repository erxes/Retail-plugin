import { ChooseConfig } from './chooseConfig';
import { AuthShell } from './components/AuthShell';
import { ClearSessionButton } from './components/clearSessionButton';
import { LoginContainer } from './login';
import { LoginActions } from './LoginActions';

export const LoginPage = () => (
  <AuthShell
    title="Тавтай морил"
    description="Үргэлжлүүлэхийн тулд нэвтэрнэ үү"
    action={<ClearSessionButton />}
  >
    <ChooseConfig />
    <div className="grid gap-5">
      <LoginContainer />
      <LoginActions />
    </div>
  </AuthShell>
);
