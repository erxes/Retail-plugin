import { ChooseConfig } from './chooseConfig';
import { AuthShell } from './components/AuthShell';
import { ClearSessionButton } from './components/clearSessionButton';
import { LoginContainer } from './login';

export const LoginPage = () => (
  <AuthShell
    title="Welcome"
    description="Please sign in to your account to continue"
    action={<ClearSessionButton />}
  >
    <ChooseConfig />
    <LoginContainer />
  </AuthShell>
);
