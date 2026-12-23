import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { endOfDay, startOfDay, subDays } from 'date-fns';
import { toast } from 'erxes-ui';
import { parseAsString, parseAsStringLiteral, useQueryStates } from 'nuqs';
import { orpc } from '@/lib/orpc';
import { parseDateRange } from '@/modules/filters/dateRange';
import { COVER_STATUSES, isOnItsWay } from './CoverStatus';

export const coverFilters = {
  created: parseAsString,
  status: parseAsStringLiteral(COVER_STATUSES),
};

const DEFAULT_DAYS = 15;
const PER_PAGE = 50;

const SENT_CHECK_MS = 5000;

const useSentBack = () => {
  const queryClient = useQueryClient();

  useQuery({
    queryKey: ['covers-sent-back'],
    queryFn: async () => {
      const { reopened } = await orpc.covers.reopen.call();

      if (reopened) {
        toast({
          variant: 'warning',
          description: `Оффисоос ${reopened} хаалт буцаагдлаа: засаад дахин дуусгана уу`,
        });
        await queryClient.invalidateQueries({ queryKey: orpc.covers.list.key() });
      }

      return reopened;
    },
    staleTime: 60_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
};

export const useCoverList = () => {
  useSentBack();

  const [{ created, status }] = useQueryStates(coverFilters);
  const range = parseDateRange(created);
  const today = new Date();
  const from = range?.from ?? startOfDay(subDays(today, DEFAULT_DAYS));
  const to = range?.to ?? endOfDay(today);

  const query = useInfiniteQuery(
    orpc.covers.list.infiniteOptions({
      input: (page: number) => ({ from, to, page, perPage: PER_PAGE }),
      initialPageParam: 1,
      getNextPageParam: (last, pages) => (last.length === PER_PAGE ? pages.length + 1 : undefined),
      placeholderData: (previous) => previous,
      // It goes to the office by itself: the list says so once it has.
      refetchInterval: ({ state }) =>
        state.data?.pages.flat().some(isOnItsWay) ? SENT_CHECK_MS : false,
    }),
  );

  const covers = (query.data?.pages ?? []).flat();

  return {
    covers: status ? covers.filter((cover) => cover.status === status) : covers,
    paging: query,
  };
};
