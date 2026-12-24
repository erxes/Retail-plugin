import { Card } from 'erxes-ui';
import type { ReactNode } from 'react';
import { Logo } from './logo';

const Terms = () => (
  <footer className="flex flex-col gap-1 text-center text-sm text-muted-foreground">
    <span>Нэвтэрснээр та манай</span>
    <span>
      <a
        href="https://erxes.io/legal/terms"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-primary-text hover:underline"
      >
        Үйлчилгээний нөхцөл
      </a>
      {' болон '}
      <a
        href="https://erxes.io/legal/privacy"
        target="_blank"
        rel="noopener noreferrer"
        className="font-medium text-primary-text hover:underline"
      >
        Нууцлалын бодлогыг
      </a>
      {' зөвшөөрнө'}
    </span>
  </footer>
);

export const AuthShell = ({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  children: ReactNode;
}) => (
  <main className="flex min-h-dvh w-full justify-center overflow-y-auto bg-sidebar px-4 py-8 sm:pt-28 snug:py-4">
    <div className="flex w-full max-w-md flex-col gap-8 snug:gap-4">
      <Logo className="mx-auto h-10 w-16 text-primary-text" />
      <Card className="relative">
        <Card.Header className="items-center text-center">
          <Card.Title>{title}</Card.Title>
          <Card.Description>{description}</Card.Description>
        </Card.Header>
        <Card.Content>
          <div className="grid gap-4">{children}</div>
        </Card.Content>
        {action && <div className="absolute top-2 right-2">{action}</div>}
      </Card>
      <Terms />
    </div>
  </main>
);
