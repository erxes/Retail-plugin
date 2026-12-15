import { useAtom, useAtomValue } from 'jotai';
import { useEffect, useState } from 'react';
import { toast } from 'erxes-ui';
import { orpc } from '@/lib/orpc';
import { cartAuditQueueAtom } from '@/store/cartAudit.store';
import { currentPosIdAtom, currentUserAtom } from '@/store/config.store';

export const CartAuditSync = () => {
  const [queue, setQueue] = useAtom(cartAuditQueueAtom);
  const user = useAtomValue(currentUserAtom);
  const posId = useAtomValue(currentPosIdAtom);
  const [failures, setFailures] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const event = queue.find((one) => one.actorId === user?.id && one.posId === posId);

  useEffect(() => {
    if (!event) return;

    let cancelled = false;

    const send = async () => {
      try {
        await orpc.logs.cart.call({
          id: event.id,
          cartId: event.cartId,
          orderId: event.orderId,
          occurredAt: new Date(event.occurredAt),
          beforeItems: event.beforeItems,
          afterItems: event.afterItems,
        });

        if (cancelled) return;

        setQueue((current) => current.filter((one) => one.id !== event.id));
        setFailures(0);
      } catch {
        if (!cancelled) setFailures((count) => count + 1);
      }
    };

    void send();

    return () => {
      cancelled = true;
    };
  }, [event, attempt, setQueue]);

  useEffect(() => {
    if (!failures) return;

    if (failures === 1)
      toast({
        variant: 'destructive',
        description: 'Өөрчлөлтийн лог илгээгдсэнгүй. Дахин илгээхээр хадгаллаа.',
      });

    const timer = setTimeout(
      () => setAttempt((count) => count + 1),
      Math.min(30_000, 5_000 * failures),
    );

    return () => clearTimeout(timer);
  }, [failures]);

  return null;
};
