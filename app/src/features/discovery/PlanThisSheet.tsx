// Figma: 4223:6063 4.5 Plan this · Send to group (file 2kbelG2zUMSgjLrSy0YLUF). Picking a group opens the schedule form
// at /plan/new with the activity already chosen, which owns the client_key, so this sheet never writes. The "Send as"
// switch is left out: a vote starts from the + New plan flow, so showing the switch here would be a choice that does nothing.
import Feather from '@expo/vector-icons/Feather';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Button, Empty, ErrorState, Label, Loading, Sheet } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { formatCount } from '../../lib/format';
import { useMyGroups } from '../groups/useMyGroups';

/** The schedule form (date, time, place) for this group with this activity already picked. */
export function scheduleHref(groupId: string, experienceId: string): string {
  return `/plan/new?group=${encodeURIComponent(groupId)}&experience=${encodeURIComponent(experienceId)}`;
}

type Props = {
  onClose: () => void; userId: string;
  experience: { id: string; name: string; image_url: string | null }; summary: string;
};

function GroupRow({ name, detail, checked, onPress }: { name: string; detail: string; checked: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityLabel={`${name}, ${detail}`} accessibilityState={{ checked }} onPress={onPress} style={styles.row}>
    <View style={[styles.ring, checked && styles.ringOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {checked && <View style={styles.dot} />}
    </View>
    <View style={styles.flex}><Label style={type.bodyStrong}>{name}</Label><Label style={styles.caption}>{detail}</Label></View>
  </Pressable>;
}

// Mounted only while open, so the send lock starts fresh each time the sheet opens.
export function PlanThisSheet({ onClose, userId, experience, summary }: Props) {
  const groups = useMyGroups(userId);
  const [picked, setPicked] = useState<string>();
  const sent = useRef(false);
  const list = groups.data ?? [];
  const groupId = picked ?? list[0]?.id;
  const group = list.find(g => g.id === groupId);

  // A second tap before the sheet closes must not open a second form.
  function send() {
    if (!group || sent.current) return;
    sent.current = true;
    onClose();
    router.push(scheduleHref(group.id, experience.id) as Href);
  }

  return <Sheet title="Plan this with…" visible onClose={onClose}>
    <View style={styles.item}>
      {experience.image_url && <Image source={{ uri: experience.image_url }} style={styles.thumb} accessible={false} />}
      <View style={styles.flex}><Label style={type.bodyStrong}>{experience.name}</Label><Label style={styles.caption}>{summary}</Label></View>
    </View>
    <Label style={styles.overline}>Your groups</Label>
    {groups.isPending ? <Loading label="Loading your groups…" />
      : groups.isError && !groups.data ? <ErrorState message="Couldn’t load your groups." onRetry={async () => { await groups.refetch(); }} />
        : list.length === 0 ? <Empty title="No groups yet" description="A plan goes to a group. Create one and share its code with friends." />
          : <View accessibilityRole="radiogroup" accessibilityLabel="Your groups">
            {list.map(g => <GroupRow key={g.id} name={g.name} detail={formatCount(g.memberCount, 'member')}
              checked={g.id === groupId} onPress={() => setPicked(g.id)} />)}
          </View>}
    <Pressable accessibilityRole="button" accessibilityLabel="New group" style={styles.row}
      onPress={() => { onClose(); router.push('/groups/new'); }}>
      <View style={styles.plus}><Feather name="plus" size={size.mapIcon} color={color.orangeInk} /></View>
      <Label style={type.bodyStrong}>New group</Label>
    </Pressable>
    {group && <>
      <Label style={styles.caption}>Next you pick a date and time, then send it.</Label>
      <Button label={`Send to ${group.name}`} onPress={send} />
    </>}
  </Sheet>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  item: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: size.iconTile + space.sm, height: size.iconTile + space.sm, borderRadius: radius.sm },
  caption: { ...type.caption, color: color.textSecondary },
  overline: { ...type.overline, color: color.textSecondary },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.xs },
  ring: { width: size.mapIcon + space.xs, height: size.mapIcon + space.xs, borderRadius: size.mapIcon, borderWidth: 1.5, borderColor: color.lineStrong, alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: color.primary, backgroundColor: color.primary },
  dot: { width: space.sm, height: space.sm, borderRadius: space.xs, backgroundColor: color.onPrimary },
  plus: { width: size.mapIcon + space.sm, height: size.mapIcon + space.sm, borderRadius: radius.xs, backgroundColor: color.tileFill, borderWidth: 1, borderColor: color.tileBorder, alignItems: 'center', justifyContent: 'center' },
});
