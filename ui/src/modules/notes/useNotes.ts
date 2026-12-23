import type { InferClientInputs, InferClientOutputs } from '@orpc/client';
import type { Client } from '@retail/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'erxes-ui';
import { orpc } from '~/orpc.ts';

export type Note = InferClientOutputs<Client>['notes']['list']['items'][number];

export type NoteKind = Note['kind'];

export const NOTE_KINDS: NoteKind[] = ['complaint', 'question'];

export const NOTE_INFO: Record<NoteKind, { key: string; label: string }> = {
  complaint: { key: 'note-complaint', label: 'Complaint' },
  question: { key: 'note-question', label: 'Question' },
};

/** Complaints and questions written to the office: an order's, or a place's still unanswered. */
export const useNotes = (about: InferClientInputs<Client>['notes']['list']) =>
  useQuery({ ...orpc.notes.list.queryOptions({ input: about }), refetchInterval: 30_000 });

export const useNoteSteps = () => {
  const queryClient = useQueryClient();

  const options = {
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: orpc.notes.key() }),
    onError: (error: Error) => toast({ variant: 'destructive', description: error.message }),
  };

  return {
    create: useMutation(orpc.notes.create.mutationOptions(options)),
    answer: useMutation(orpc.notes.answer.mutationOptions(options)),
  };
};
