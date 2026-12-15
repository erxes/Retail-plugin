import { IconBrush } from '@tabler/icons-react';
import { useMutation } from '@tanstack/react-query';
import { Button, IconTip, Spinner, toast } from 'erxes-ui';
import { orpc } from '@/lib/orpc';
import { clearSession } from '../session';

const clearSessionLabel = 'Сессийг цэвэрлээд дахин ачаалах';

export const ClearSessionButton = () => {
  const logout = useMutation(
    orpc.auth.logout.mutationOptions({
      onError: ({ message }) => toast({ variant: 'destructive', description: message }),
      onSuccess: clearSession,
    }),
  );

  return (
    <IconTip label={clearSessionLabel}>
      <Button
        type="button"
        variant="ghost"
        tone="muted"
        size="icon"
        disabled={logout.isPending}
        onClick={() => logout.mutate({})}
        aria-label={clearSessionLabel}
      >
        {logout.isPending ? <Spinner size="sm" /> : <IconBrush />}
      </Button>
    </IconTip>
  );
};
