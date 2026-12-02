import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { BestTimesScreen } from '@/features/rounds/availability';

// After the time is committed the round moves to suggestions (PLAN-4), which has no route yet; go back to the round.
export default function BestTimesRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  return <BestTimesScreen viewerId={session?.user.id ?? ''} roundId={id} onBack={() => router.back()}
    onShowMine={() => router.replace(`/round/${id}/availability` as never)}
    onCommitted={() => router.back()} />;
}
