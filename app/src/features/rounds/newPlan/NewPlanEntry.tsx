// PLAN-1 (TEC-163): /round/new. Picks the group when the link didn't name one, then opens the New plan form.
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Chip, Empty, ErrorState, Label, Loading, Screen } from '@/ui';
import { type } from '@/ui/theme';
import { useAuth } from '../../auth';
import { fetchGroups } from '../../picks/api';
import { NewPlanScreen } from './NewPlanScreen';

export function NewPlanEntry() {
  const { group, experience, idea } = useLocalSearchParams<{ group?: string; experience?: string; idea?: string }>();
  const { session } = useAuth();
  const groups = useQuery({ queryKey: ['my-groups'], queryFn: fetchGroups, enabled: !group });
  if (!session) return null;
  const groupId = group || (groups.data?.length === 1 ? groups.data[0].id : undefined);
  if (groupId) return <NewPlanScreen userId={session.user.id} groupId={groupId} experienceId={experience || undefined} ideaTitle={idea || undefined}
    onClose={() => router.back()} onStarted={round => router.replace(`/round/${round.round_id}`)} onOpen={href => router.push(href)} />;
  if (groups.isLoading) return <Screen><Loading label="Loading your groups…" /></Screen>;
  if (groups.isError) return <Screen><ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} /></Screen>;
  if (!groups.data?.length) return <Screen><Empty title="No groups yet" description="Create or join a group before starting a plan." /></Screen>;
  return <Screen>
    <Label accessibilityRole="header" style={type.title1}>Which group?</Label>
    {groups.data.map(g => <Chip key={g.id} label={g.name} onPress={() => router.setParams({ group: g.id })} />)}
  </Screen>;
}
