// Figma: 4169:193 2.3 Group lobby, "Not joined yet" card; 4192:3149 Remind Sam; 4225:10074 Remind all; 4225:10157 Remind Priya
// (file 2kbelG2zUMSgjLrSy0YLUF). People invited who have not joined, each with Remind, plus Remind all. The server
// decides who can be reminded; a person's Remind button only shows when the server says the viewer may use it.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { avatarUrl } from '../../lib/avatar';
import { Avatar, Button, Card, Label, Loading, RefreshNotice } from '../../ui';
import { color, minTap, space, type } from '../../ui/theme';
import { fetchPendingInvites, invitedAgo, invitesKey, reminderNotice, remindRecipients, remindedAgo, type PendingInvite } from './remind';

// A key outlives a lost response for this long. After that a new tap is a new request.
const KEY_TTL_MS = 2 * 60_000;

export function NotJoinedCard({ groupId, onNotice }: { groupId: string; onNotice: (message: string) => void }) {
  const queryClient = useQueryClient();
  const invites = useQuery({ queryKey: invitesKey(groupId), queryFn: () => fetchPendingInvites(groupId), refetchInterval: 30_000 });
  // One key per target, kept until that reminder succeeds, so a retry after a lost response never reminds twice.
  const keys = useRef(new Map<string, { key: string; at: number }>());
  const now = invites.dataUpdatedAt; // "x hours ago" is measured from the last refresh

  if (invites.isPending) return <Card><Loading label="Loading invitations…" variant="skeleton" rows={2} /></Card>;
  const list = invites.data;
  if (!list) return <Card>
    <Label accessibilityRole="header" style={type.title2}>Not joined yet</Label>
    <RefreshNotice title="Couldn’t load invitations" message="Check your connection and try again." onRetry={() => { void invites.refetch(); }} />
  </Card>;
  if (list.length === 0) return null; // everyone invited has joined or answered

  async function remind(target: string[] | 'all', names: string[]) {
    const id = target === 'all' ? 'all' : target.join(',');
    const held = keys.current.get(id);
    const entry = held && Date.now() - held.at < KEY_TTL_MS ? held : { key: randomUUID(), at: Date.now() };
    keys.current.set(id, entry);
    const result = await remindRecipients(groupId, target, entry.key);
    keys.current.delete(id);
    onNotice(reminderNotice(result, names));
    await queryClient.invalidateQueries({ queryKey: invitesKey(groupId) });
  }

  const remindable = list.filter(invite => invite.canRemind);
  return <Card>
    <View style={styles.header}>
      <Label accessibilityRole="header" style={[type.title2, styles.flex]}>Not joined yet</Label>
      {remindable.length > 1 && <Button label="Remind all" accessibilityLabel={`Remind all ${remindable.length} people`} variant="text" size="compact"
        errorMessage="Couldn’t send reminders. Try again." onPress={() => remind('all', [])} />}
    </View>
    {invites.isError && <RefreshNotice onRetry={() => { void invites.refetch(); }} />}
    {list.map(invite => <InviteRow key={invite.inviteId} invite={invite} now={now}
      onRemind={() => remind([invite.recipientId], [invite.name.split(' ')[0]])} />)}
  </Card>;
}

function InviteRow({ invite, now, onRemind }: { invite: PendingInvite; now: number; onRemind: () => Promise<void> }) {
  return <View style={styles.row}>
    <Avatar name={invite.name} uri={avatarUrl(invite.avatarPath)} />
    <View style={styles.flex}>
      <Label style={type.bodyStrong}>{invite.name}</Label>
      <Label style={styles.caption}>{invitedAgo(invite.invitedAt, now)}</Label>
      {invite.lastRemindedAt && <Label style={styles.caption}>{remindedAgo(invite.lastRemindedAt, now)}</Label>}
    </View>
    {invite.canRemind && <Button label="Remind" accessibilityLabel={`Remind ${invite.name}`} variant="secondary" size="small"
      errorMessage="Couldn’t send the reminder. Try again." onPress={onRemind} />}
  </View>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
  flex: { flex: 1 },
  caption: { ...type.caption, color: color.textSecondary },
});
