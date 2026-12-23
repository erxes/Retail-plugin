import { IconMessagePlus } from '@tabler/icons-react';
import { Button, PanelSection, Select, Textarea } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { NoteItem } from './NoteItem.tsx';
import { NOTE_INFO, NOTE_KINDS, type NoteKind, useNotes, useNoteSteps } from './useNotes.ts';

const NoteForm = ({ orderId, onDone }: { orderId: string; onDone: () => void }) => {
  const { t } = useTranslation('retail');
  const { create } = useNoteSteps();
  const [kind, setKind] = useState<NoteKind>('complaint');
  const [text, setText] = useState('');

  return (
    <div className="flex flex-col gap-2 py-2">
      <Select<NoteKind> value={kind} onValueChange={(next) => next && setKind(next)}>
        <Select.Trigger className="w-40" aria-label={t('note-kind', 'Complaint or question')}>
          <Select.Value>{t(NOTE_INFO[kind].key, NOTE_INFO[kind].label)}</Select.Value>
        </Select.Trigger>
        <Select.Content>
          {NOTE_KINDS.map((one) => (
            <Select.Item key={one} value={one}>
              {t(NOTE_INFO[one].key, NOTE_INFO[one].label)}
            </Select.Item>
          ))}
        </Select.Content>
      </Select>
      <Textarea
        aria-label={t('note-text', 'What happened')}
        placeholder={t('note-text-placeholder', 'What the shop said, what is wrong')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <span className="flex justify-end gap-1">
        <Button type="button" size="sm" variant="ghost" onClick={onDone}>
          {t('leave-it', 'Go back')}
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={text.trim() === '' || create.isPending}
          onClick={() => create.mutate({ orderId, kind, text: text.trim() }, { onSuccess: onDone })}
        >
          {t('note-save', 'Write it down')}
        </Button>
      </span>
    </div>
  );
};

/** What was said about an order: a shop's complaint, a keeper's question, and the answers. */
export const OrderNotes = ({ orderId }: { orderId: string }) => {
  const { t } = useTranslation('retail');
  const notes = useNotes({ orderId }).data?.items ?? [];
  const [writing, setWriting] = useState(false);

  return (
    <PanelSection title={t('notes', 'Complaints and questions')}>
      <ul className="flex flex-col divide-y">
        {notes.map((note) => (
          <NoteItem key={note.id} note={note} withOrder={false} />
        ))}
      </ul>
      {writing ? (
        <NoteForm orderId={orderId} onDone={() => setWriting(false)} />
      ) : (
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="self-start"
          onClick={() => setWriting(true)}
        >
          <IconMessagePlus />
          {t('note-add', 'Write a complaint or question')}
        </Button>
      )}
    </PanelSection>
  );
};
