import { useInfiniteQuery, useQueryClient } from '@tanstack/react-query';
import { activityKey, fetchActivityPage, markActivityRead, markAllActivityRead, type ActivityCursor, type ActivityFilter,
  type ActivityPage } from './api';

// One query per segment, so switching segments never clears what another one holds.
const feedOptions = (filter: ActivityFilter) => ({
  queryKey: [...activityKey, filter],
  queryFn: ({ pageParam }: { pageParam: ActivityCursor | null }) => fetchActivityPage(filter, pageParam),
  initialPageParam: null as ActivityCursor | null,
  getNextPageParam: (last: ActivityPage) => last.next_cursor,
});

export function useActivity(filter: ActivityFilter) {
  return useInfiniteQuery(feedOptions(filter));
}

export function useMarkRead() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: activityKey });
  return {
    async markOne(id: string) { await markActivityRead([id]); await refresh(); },
    async markAll() { await markAllActivityRead(); await refresh(); },
  };
}

/** The number of New rows. The Activity tab's badge, the bell's dot on Home and the New section all read this one
 * count, so they always agree (F19). Signed out, nothing is fetched. */
export function useActivityUnread(enabled = true) {
  const feed = useInfiniteQuery({ ...feedOptions('all'), enabled });
  return feed.data?.pages[0]?.unread_count ?? 0;
}
