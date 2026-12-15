import type { orders } from '#/db/schema.ts';

type Status = typeof orders.$inferSelect.status;

/** An order is open until it is paid, then complete; one kept to pay later waits as pending. */
export const statusAfter = ({ paid, type }: { paid: boolean; type: string }): Status => {
  if (paid) return 'complete';

  return type === 'save' ? 'pending' : 'new';
};
