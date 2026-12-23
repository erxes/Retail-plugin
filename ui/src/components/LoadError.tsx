import { IconRefresh } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { Button, cn } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

/** Whether a read failed for want of the server (the connection dropped, the API restarted). */
const unreachable = (error: Error) =>
  error instanceof TypeError || /failed to fetch|networkerror|load failed/i.test(error.message);

/** A failed read in the member's words, for a control that takes text: a board column. */
export const useErrorText = () => {
  const { t } = useTranslation('retail');

  return (error: Error) =>
    unreachable(error)
      ? t('load-unreachable', 'The server did not answer. Check the connection and try again.')
      : error.message;
};

/**
 * A read that failed, in the member's words, and a way to try again: Try again reads once more
 * every query on the page that failed. The browser's own words for a dropped connection («Failed
 * to fetch») never show.
 */
export const LoadError = ({ error, className }: { error: Error; className?: string }) => {
  const { t } = useTranslation('retail');
  const client = useQueryClient();
  const textOf = useErrorText();

  return (
    <div role="alert" className={cn('flex flex-col items-start gap-2 text-sm', className)}>
      <p className="text-destructive">{textOf(error)}</p>
      <Button
        variant="outline"
        size="sm"
        onClick={() =>
          void client.refetchQueries({
            type: 'active',
            predicate: (query) => query.state.status === 'error',
          })
        }
      >
        <IconRefresh />
        {t('try-again', 'Try again')}
      </Button>
    </div>
  );
};

/** A record's title while it could not be read. */
export const NotLoaded = () => {
  const { t } = useTranslation('retail');

  return <span className="truncate text-muted-foreground">{t('not-loaded', 'Not loaded')}</span>;
};
