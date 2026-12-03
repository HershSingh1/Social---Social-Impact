// Figma: 4197:3750 Organizer page (file 2kbelG2zUMSgjLrSy0YLUF), nav bar with back and share. Personal hosts only (D24): the
// "Verified organization" line becomes "Personal events" and past rows show the date without an attendance count.
import { useQuery } from '@tanstack/react-query';
import { router, type Href, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import * as Linking from 'expo-linking';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Empty, ErrorState, Label, Loading, NavBar, NavIconButton, Overline, RefreshNotice } from '../../ui';
import { color, screenGradient, inset, minTap, radius, shadow, size, space, type } from '../../ui/theme';
import { formatDate, formatMoney, formatTime, joinMeta } from '../../lib/format';
import { deviceZone } from './EventPreview';
import { loadOrganizer, organizerKey, splitEvents, type OrganizerEvent } from './organizer';
import { Icon } from '@/ui/Icon';

function priceText(event: OrganizerEvent) {
  if (event.price_kind === 'unknown') return null;
  return formatMoney({ min: event.price_kind === 'free' ? 0 : event.price_min, max: event.price_max });
}

function EventRow({ event, past }: { event: OrganizerEvent; past: boolean }) {
  const start = event.starts_at ? new Date(event.starts_at) : null;
  // The viewer's own clock (D23), like the preview.
  const zone = { timeZone: deviceZone() };
  const when = start ? (past ? formatDate(start, zone) : joinMeta([formatDate(start, zone), formatTime(start, zone)])) : null;
  const meta = joinMeta([when, past ? null : priceText(event)]);
  return <Pressable accessibilityRole="button" accessibilityLabel={joinMeta([event.name, meta])}
    onPress={() => router.push(`/experience/${event.id}` as Href)} style={styles.row}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name="calendar" size={size.mapIcon} color={color.text} />
    </View>
    <View style={styles.text}>
      <Label style={type.subhead}>{event.name}</Label>
      {meta ? <Label style={styles.meta}>{meta}</Label> : null}
    </View>
    <Icon name="chevron-right" size={16} color={color.text} />
  </Pressable>;
}

function Section({ title, events, past }: { title: string; events: OrganizerEvent[]; past: boolean }) {
  return <>
    <Overline accessibilityRole="header">{`${title} · ${events.length}`}</Overline>
    <View style={styles.card}>
      {events.map((event, i) => <View key={event.id}>
        {i > 0 && <View style={styles.divider} />}
        <EventRow event={event} past={past} />
      </View>)}
    </View>
  </>;
}

export default function OrganizerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const hostId = Array.isArray(id) ? id[0] : id;
  const organizer = useQuery({ queryKey: organizerKey(hostId), queryFn: () => loadOrganizer(hostId), enabled: !!hostId });
  const retry = async () => { await organizer.refetch(); };

  let body;
  if (organizer.isPending) body = <Loading label="Loading organizer…" />;
  else if (organizer.data === undefined) body = <ErrorState title="Couldn’t load this organizer" message="Check your connection and try again." onRetry={retry} />;
  else if (organizer.data === null) body = <Empty title="No events here" description="This person has no published events right now." icon="calendar" />;
  else {
    const name = organizer.data.display_name?.trim() || 'Event host';
    const { upcoming, past } = splitEvents(organizer.data.events);
    body = <>
      {organizer.isError && <RefreshNotice onRetry={retry} />}
      <View style={styles.header}>
        <Avatar name={name} size="xl" />
        <Label accessibilityRole="header" style={type.title2}>{name}</Label>
        <Label style={styles.meta}>Personal events</Label>
      </View>
      {upcoming.length ? <Section title="Upcoming" events={upcoming} past={false} />
        : <Empty title="No upcoming events" description="Check back later for new events from this host." />}
      {past.length > 0 && <Section title="Past" events={past} past />}
    </>;
  }

  return <SafeAreaView style={styles.screen}>
    <NavBar title=""
      left={<NavIconButton label="Back" onPress={() => router.back()} icon={<Icon name="chevron-left" size={24} color={color.text} />} />}
      right={hostId && organizer.data ? <NavIconButton label="Share this host" icon={<Icon name="share" size={24} color={color.text} />}
        onPress={() => { void Share.share({ message: `${organizer.data?.display_name?.trim() || 'Events'} on Sidequest: ${Linking.createURL(`/organizer/${hostId}`)}` }); }} /> : undefined} />
    <ScrollView contentContainerStyle={styles.content}>{body}</ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  header: { alignItems: 'center', gap: space.sm, paddingTop: space.md, paddingBottom: space.sm },
  card: { backgroundColor: color.bg, borderRadius: radius.lg, paddingHorizontal: space.lg, paddingVertical: space.xs, boxShadow: [...shadow.card] },
  divider: { height: 1, backgroundColor: color.line },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  meta: { ...type.caption, color: color.textSecondary },
});
