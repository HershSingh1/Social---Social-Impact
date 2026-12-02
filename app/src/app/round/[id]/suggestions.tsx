import { router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { SuggestionsScreen } from '@/features/rounds/suggestions/SuggestionsScreen';

// /round/[id]/suggestions: 3.5 Group suggestions (PLAN-4, TEC-168). A card pushes the shared experience detail, so
// Back returns here with the filter and shortlist as they were.
export default function SuggestionsRoute() {
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  return <SuggestionsScreen viewerId={session?.user.id ?? ''} roundId={id} onBack={() => router.back()}
    onOpenExperience={experienceId => router.push(`/experience/${experienceId}` as never)}
    onChangeTime={() => router.replace(`/round/${id}/best-times` as never)}
    onVoteOpened={() => router.replace(`/round/${id}` as never)} />;
}
