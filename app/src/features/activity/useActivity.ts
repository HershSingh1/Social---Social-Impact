import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { activityKey, fetchActivityPage, markActivityRead, markAllActivityRead, type ActivityFilter } from './api';

// One query per segment, so switching segments never clears what another one holds.
export function useActivity(filter: ActivityFilter) {
  return useInfiniteQuery({
    queryKey: [...activityKey, filter],
    queryFn: ({ pageParam }) => fetchActivityPage(filter, pageParam),
    initialPageParam: null as Awaited<ReturnType<typeof fetchActivityPage>>['next_cursor'],
    getNextPageParam: last => last.next_cursor,
  });
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: activityKey });
  return {
    async markOne(id: string) { await markActivityRead([id]); await refresh(); },
    async markAll() { await markAllActivityRead(); await refresh(); },
  };
}
