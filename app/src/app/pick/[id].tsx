import { useQuery } from '@tanstack/react-query';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/features/auth';
import { supabase } from '@/lib/supabase';
import { Empty, ErrorState, Loading, Screen } from '@/ui';

async function resolvePick(id: string) {
  const round = await supabase.from('planning_rounds').select('id').eq('pick_id', id).maybeSingle();
  if (round.error) throw round.error;
  if (round.data) return `/round/${round.data.id}/vote` as const;

  const [plan, pick] = await Promise.all([
    supabase.from('plans').select('id').eq('pick_id', id).limit(1).maybeSingle(),
    supabase.from('picks').select('title,group_id').eq('id', id).maybeSingle(),
  ]);
  if (plan.error) throw plan.error;
  if (pick.error) throw pick.error;
  if (plan.data) return `/plan/${plan.data.id}` as const;
  return pick.data;
}

export default function PickLink() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session } = useAuth();
  const query = useQuery({
    queryKey: ['pick-link', session?.user.id, id],
    queryFn: () => resolvePick(id),
    enabled: Boolean(session && id),
  });
  if (!session) return null;
  if (query.isPending) return <Screen><Loading label="Opening vote…" /></Screen>;
  if (query.isError) return <Screen><ErrorState message="Couldn’t open this vote."
    onRetry={async () => { await query.refetch(); }} /></Screen>;
  if (typeof query.data === 'string') return <Redirect href={query.data} />;
  const pick = query.data;
  return <Screen>
    <Empty title={pick?.title ?? 'Vote unavailable'}
      description={pick ? 'Open the group to see what’s being planned.' : 'This vote may have ended or you may no longer have access.'}
      action={pick ? { label: 'Open group', onPress: () => router.replace(`/groups/${pick.group_id}`) }
        : { label: 'Go home', onPress: () => router.replace('/') }} />
  </Screen>;
}
