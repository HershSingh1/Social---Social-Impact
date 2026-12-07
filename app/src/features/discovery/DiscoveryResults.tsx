import { useQuery } from '@tanstack/react-query';
import { useMemo, type ReactNode } from 'react';
import { View } from 'react-native';
import { Button, Empty, ErrorState, Loading } from '../../ui';
import { space } from '../../ui/theme';
import { useOptionalAuth } from '../auth/authContext';
import { fetchInterests, interestsKey, withInterests } from '../quiz/quiz';
import { useFilters } from './FiltersContext';
import { isLocalSpot } from './localSpots';
import { useDiscovery } from './useDiscovery';
import type { Experience } from './useExperiences';

export function NoMatches() {
  const { clear, filters } = useFilters();
  return <View>
    {filters.localOnly
      ? <Empty title="No local spots yet" description="Add one with the + button." />
      : <Empty title="Nothing matches here" description="Try a different activity or price." />}
    <View style={{ paddingHorizontal: space.lg }}><Button label="Clear filters" variant="secondary" onPress={clear} /></View>
  </View>;
}

const LOAD_ERROR = 'Couldn’t load experiences. Check your connection and try again.';

// Loading, Empty, Error and Ready for the experience list. The Map and List both render their own view of the
// filtered experiences through `children`. A failed refresh keeps the experiences already on screen.
export function DiscoveryResults({ children, community = false, statusTop = 0 }: { children: (experiences: Experience[]) => ReactNode; community?: boolean; statusTop?: number }) {
  const { query, results: filtered } = useDiscovery();
  // The person's own quiz answers put matching categories first. Skipping the quiz, or a failed read, changes nothing.
  const userId = useOptionalAuth()?.session?.user.id;
  const interests = useQuery({ queryKey: interestsKey(userId), queryFn: fetchInterests, enabled: Boolean(userId), retry: 1 });
  const results = useMemo(() => {
    if (!filtered) return undefined;
    return withInterests(community ? filtered.filter(isLocalSpot) : filtered, interests.data);
  }, [community, filtered, interests.data]);
  const retry = async () => { await query.refetch(); };
  const status = (node: ReactNode) => <View style={{ paddingTop: statusTop }}>{node}</View>;
  if (!results) {
    return status(query.isError ? <ErrorState message={LOAD_ERROR} onRetry={retry} /> : <Loading label="Loading experiences…" />);
  }
  const empty = community && !query.data?.some(isLocalSpot)
    ? <Empty title="No Community experiences yet" description="Share an experience or check back soon." />
    : query.data?.length === 0 ? <Empty title="No experiences yet" description="Check back soon." />
      : results.length === 0 ? <NoMatches /> : null;
  const refreshError = query.isError && <ErrorState message={LOAD_ERROR} onRetry={retry} />;
  if (empty) return status(<>{refreshError}{empty}</>);
  return <>{refreshError && status(refreshError)}{children(results)}</>;
}
