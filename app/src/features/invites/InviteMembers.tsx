// Figma: 4169:193 lobby and 4192:2481 invites. In-app invites offer people already known in Figo.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { Avatar, Button, Empty, ErrorState, Label, Loading, Sheet, TextField } from '@/ui';
import { space } from '@/ui/theme';
import { inviteCandidates, inviteToGroup } from './candidates';
import { invitesKey } from './remind';

export function InviteMembers({ groupId, userId }: { groupId: string; userId: string }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const keys = useRef(new Map<string, string>());
  const client = useQueryClient();
  const people = useQuery({
    enabled: open, queryKey: ['invite-candidates', userId, groupId],
    queryFn: () => inviteCandidates(userId, groupId),
  });

  async function invite(id: string) {
    const key = keys.current.get(id) ?? randomUUID();
    keys.current.set(id, key);
    await inviteToGroup(groupId, id, key);
    setSent(current => [...current, id]);
    keys.current.delete(id);
    await client.invalidateQueries({ queryKey: invitesKey(groupId) });
  }

  const matches = (people.data ?? []).filter(person => person.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  return <>
    <Button label="Invite on Figo" variant="secondary" onPress={() => { setSearch(''); setOpen(true); }} />
    <Sheet title="Invite on Figo" visible={open} onClose={() => setOpen(false)}>
      <TextField label="Search by name" value={search} onChangeText={setSearch} autoCorrect={false} />
      {people.isPending && <Loading label="Looking for people you know…" />}
      {people.isError && <ErrorState message="Couldn’t load people." onRetry={async () => { await people.refetch(); }} />}
      {people.data && matches.length === 0 && <Empty title="No people found" description="Share the group code to invite someone new." />}
      {matches.map(person => <View key={person.id} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.sm }}>
        <Avatar name={person.name} uri={person.uri} />
        <Label style={{ flexGrow: 1 }}>{person.name}</Label>
        {sent.includes(person.id) ? <Label accessibilityLiveRegion="polite">Invited</Label>
          : <Button label="Invite" accessibilityLabel={`Invite ${person.name}`} size="small"
            errorMessage="Couldn’t send this invite. Try again." onPress={() => invite(person.id)} />}
      </View>)}
    </Sheet>
  </>;
}
