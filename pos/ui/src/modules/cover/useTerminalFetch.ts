import { useQueryClient } from '@tanstack/react-query';
import { useAtomValue } from 'jotai';
import { useRef, useState } from 'react';
import { v4 as uuid } from 'uuid';
import { z } from 'zod';
import { toast } from 'erxes-ui';
import { useConfig } from '@/hooks/useConfig';
import { orpc } from '@/lib/orpc';
import type { Bank, Cover } from '@/lib/types';
import { BANKS } from '@/modules/payment/labels';
import { golomtIdAtom, golomtPortNoAtom } from '@/store/ui.store';
import { settle } from './terminals';
import { onError } from '@/lib/onError';

const Pending = z.object({
  coverId: z.string(),
  resultId: z.string(),
  bank: z.enum(BANKS),
  response: z.string().optional(),
});

type Pending = z.infer<typeof Pending>;

const storageKey = (coverId: string) => `cover-terminal-result:${coverId}`;
const UNKNOWN = 'unknown; verify the terminal before retrying settlement';
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const readPending = (coverId: string) => {
  try {
    const kept = Pending.safeParse(JSON.parse(localStorage.getItem(storageKey(coverId)) ?? 'null'));

    return kept.success && kept.data.coverId === coverId ? kept.data : null;
  } catch {
    return null;
  }
};

const answeredOn = (cover: Cover, entry: Pending) =>
  cover.details.some((detail) =>
    detail.terminalResults.some(
      (result) =>
        result.id === entry.resultId &&
        result.response !== undefined &&
        (entry.response === undefined || result.response === entry.response),
    ),
  );

const useAlone = () => {
  const running = useRef(false);
  const [busy, setBusy] = useState(false);

  const alone = async (job: () => Promise<void>) => {
    if (running.current) return;

    running.current = true;
    setBusy(true);

    try {
      await job();
    } catch (error) {
      onError(messageOf(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return { alone, busy };
};

export const useTerminalFetch = (cover: Cover, saveCounts: () => Promise<unknown>) => {
  const queryClient = useQueryClient();
  const { config } = useConfig();
  const device = { terminalId: useAtomValue(golomtIdAtom), portNo: useAtomValue(golomtPortNoAtom) };
  const { alone, busy } = useAlone();
  const [pending, setPending] = useState(() => readPending(cover.id));

  const persist = async (entry: Pending) => {
    const held = await orpc.covers.terminalResult.call({
      id: entry.coverId,
      resultId: entry.resultId,
      bank: entry.bank,
      response: entry.response ?? null,
    });

    queryClient.setQueryData(orpc.covers.detail.queryKey({ input: { id: held.id } }), held);

    return held;
  };

  const forget = (entry: Pending) => {
    localStorage.removeItem(storageKey(entry.coverId));
    setPending(null);
  };

  const ask = async (bank: Bank) =>
    JSON.stringify(
      (await settle(config, bank, device).catch((error: unknown) => {
        onError(messageOf(error));

        return { error: messageOf(error), outcome: UNKNOWN };
      })) ?? null,
    );

  const fetchTerminal = (bank: Bank) => {
    if (cover.status === 'confirm') return;

    if (pending) {
      onError('Өмнөх терминалын үр дүнг эхлээд хадгална уу');

      return;
    }

    void alone(async () => {
      await saveCounts();

      const booked: Pending = { coverId: cover.id, resultId: uuid(), bank };

      localStorage.setItem(storageKey(cover.id), JSON.stringify(booked));
      setPending(booked);
      await persist(booked);

      const answered: Pending = { ...booked, response: await ask(bank) };

      setPending(answered);

      try {
        localStorage.setItem(storageKey(cover.id), JSON.stringify(answered));
      } catch (error) {
        onError(`Хариуг браузерт нөөцөлж чадсангүй: ${messageOf(error)}`);
      }

      await persist(answered);
      forget(answered);
      toast({ description: 'Терминалын хариу хадгалагдлаа' });
    });
  };

  const retryPending = () =>
    void alone(async () => {
      if (!pending) return;

      const held = await persist({ ...pending, response: undefined });

      if (!answeredOn(held, pending)) {
        await persist({
          ...pending,
          response:
            pending.response ??
            JSON.stringify({
              error: 'Browser closed before the terminal response was recorded',
              outcome: UNKNOWN,
            }),
        });
        toast({ description: 'Терминалын үр дүн хадгалагдлаа' });
      }

      forget(pending);
    });

  return { fetchTerminal, retryPending, busy, pending };
};

export type TerminalFetch = ReturnType<typeof useTerminalFetch>;
