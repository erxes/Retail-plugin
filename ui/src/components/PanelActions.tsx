import { IconArchive, IconArchiveOff, IconDots, IconTrash } from '@tabler/icons-react';
import { Button, DropdownMenu } from 'erxes-ui';
import { useTranslation } from 'react-i18next';
import type { RowAction } from './columns.tsx';

export interface PanelAction extends RowAction {
  disabled?: boolean;
  /**
   * `next` is the record's next step, a button in the app's colour. `quiet` waits in the menu, as
   * whatever is `destructive` does: putting a record away or deleting it is never what a hand
   * lands on.
   */
  tone?: 'next' | 'quiet';
}

/** Deleting a record, and putting it away or bringing it back: the same words on every record. */
export const useRecordActions = () => {
  const { t } = useTranslation('retail');

  return {
    remove: (onSelect: () => void, disabled = false): PanelAction => ({
      value: 'delete',
      label: t('delete', 'Delete'),
      icon: IconTrash,
      destructive: true,
      disabled,
      onSelect,
    }),
    archive: (archived: boolean, onSelect: () => void, disabled = false): PanelAction => ({
      value: 'archive',
      label: archived ? t('restore', 'Bring back') : t('archive', 'Archive'),
      icon: archived ? IconArchiveOff : IconArchive,
      tone: 'quiet',
      disabled,
      onSelect,
    }),
  };
};

const waits = ({ tone, destructive }: PanelAction) => tone === 'quiet' || destructive;

/**
 * What the member can do with a record, in its panel's header: the first as a button with its
 * words, the rest in the "⋯" menu. The header gives its actions all the room they ask for, so a
 * second button with words pushes the record's name and the close button off a narrow panel.
 */
export const PanelActions = ({ actions }: { actions: (PanelAction | false)[] }) => {
  const { t } = useTranslation('retail');
  const all = actions.filter((action) => action !== false);
  const first = all[0] && !waits(all[0]) ? all[0] : undefined;
  const menu = first ? all.slice(1) : all;
  const more = t('more-actions', 'More actions');

  return (
    <>
      {first && (
        <Button
          size="sm"
          variant={first.tone === 'next' ? 'default' : 'secondary'}
          disabled={first.disabled}
          onClick={first.onSelect}
        >
          <first.icon />
          {first.label}
        </Button>
      )}
      {menu.length > 0 && (
        <DropdownMenu>
          <DropdownMenu.Trigger
            render={<Button size="icon" variant="ghost" aria-label={more} title={more} />}
          >
            <IconDots />
          </DropdownMenu.Trigger>
          <DropdownMenu.Content align="end" className="min-w-48">
            {menu.map((action) => (
              <DropdownMenu.Item
                key={action.value}
                variant={action.destructive ? 'destructive' : 'default'}
                disabled={action.disabled}
                onClick={action.onSelect}
              >
                <action.icon />
                {action.label}
              </DropdownMenu.Item>
            ))}
          </DropdownMenu.Content>
        </DropdownMenu>
      )}
    </>
  );
};
