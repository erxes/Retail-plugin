import { memberQueries } from '@erxes/core-contract/client';
import { IconSend } from '@tabler/icons-react';
import { Badge, Button, Input, MemberInline, useFormat, useOpenRecord } from 'erxes-ui';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PERMISSIONS } from '@retail/api/permissions';
import { ORDER_TYPE } from '@/selling/useOrders.ts';
import { useCan } from '~/components/useCan.ts';
import { type Note, NOTE_INFO, useNoteSteps } from './useNotes.ts';

const AnswerForm = ({ note }: { note: Note }) => {
  const { t } = useTranslation('retail');
  const { answer } = useNoteSteps();
  const [text, setText] = useState('');
  const label = t('note-answer', 'Answer');

  return (
    <span className="flex items-center gap-1">
      <Input
        className="h-8 min-w-0 flex-1"
        aria-label={label}
        placeholder={t('note-answer-placeholder', 'What the driver or keeper should do')}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      <Button
        type="button"
        size="sm"
        disabled={text.trim() === '' || answer.isPending}
        onClick={() =>
          answer.mutate({ id: note.id, answer: text.trim() }, { onSuccess: () => setText('') })
        }
      >
        <IconSend />
        {label}
      </Button>
    </span>
  );
};

/** A complaint or question: who wrote it and when, about what, and the office's answer. */
export const NoteItem = ({ note, withOrder }: { note: Note; withOrder: boolean }) => {
  const { t } = useTranslation('retail');
  const { date } = useFormat();
  const { open } = useOpenRecord();
  const answers = useCan()(PERMISSIONS.orderAccept);
  const { key, label } = NOTE_INFO[note.kind];
  const { orderId } = note;

  return (
    <li className="flex flex-col gap-1.5 py-2 text-xs">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant={note.kind === 'complaint' ? 'destructive' : 'info'}>{t(key, label)}</Badge>
        <MemberInline memberId={note.createdBy} members={memberQueries} size="sm" />
        <span className="text-muted-foreground">{date(note.createdAt, 'MM.dd HH:mm')}</span>
        {withOrder && note.companyName && <span className="font-medium">{note.companyName}</span>}
        {withOrder && orderId && (
          <Button
            type="button"
            size="flush"
            variant="link"
            onClick={() => open({ contentType: ORDER_TYPE, contentId: orderId })}
          >
            {note.orderNumber}
          </Button>
        )}
      </span>
      <span className="text-sm">{note.text}</span>
      {note.answeredAt ? (
        <span className="flex flex-wrap items-center gap-x-2 border-l-2 border-primary/40 pl-2">
          <span className="text-sm">{note.answer}</span>
          <MemberInline memberId={note.answeredBy ?? ''} members={memberQueries} size="sm" />
          <span className="text-muted-foreground">{date(note.answeredAt, 'MM.dd HH:mm')}</span>
        </span>
      ) : (
        answers && <AnswerForm note={note} />
      )}
    </li>
  );
};
