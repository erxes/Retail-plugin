import { useTranslation } from 'react-i18next';
import { NoteItem } from '@/notes/NoteItem.tsx';
import { useNotes } from '@/notes/useNotes.ts';
import { Section } from './TodayParts.tsx';

/** What drivers, keepers and reps wrote to this office and nobody answered yet. */
export const TodayNotes = ({ branchId }: { branchId: string }) => {
  const { t } = useTranslation('retail');
  const notes = useNotes({ branchId, open: true }).data?.items ?? [];

  if (notes.length === 0) return null;

  return (
    <Section
      title={t('today-notes', {
        count: notes.length,
        defaultValue: 'Complaints and questions waiting for an answer: {{count}}',
      })}
    >
      <ul className="flex flex-col divide-y">
        {notes.map((note) => (
          <NoteItem key={note.id} note={note} withOrder />
        ))}
      </ul>
    </Section>
  );
};
