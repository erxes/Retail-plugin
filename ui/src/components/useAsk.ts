import { useConfirm } from 'erxes-ui';
import { useTranslation } from 'react-i18next';

interface Question {
  message: string;
  /** What the button does, in its own words: «Захиалгыг цуцлах», never «Батлах». */
  act: string;
  destructive?: boolean;
}

/** Asks before a step that is not taken back: one button does it and says so, the other goes back. */
export const useAsk = () => {
  const { t } = useTranslation('retail');
  const { confirm } = useConfirm();

  const ask = ({ message, act, destructive }: Question, run: () => void) =>
    void confirm({
      message,
      options: {
        okLabel: act,
        cancelLabel: t('leave-it', 'Go back'),
        variants: destructive ? { ok: 'destructive' } : undefined,
      },
    }).then(run);

  return {
    ask,
    askDelete: (message: string, run: () => void) =>
      ask({ message, act: t('delete', 'Delete'), destructive: true }, run),
  };
};
