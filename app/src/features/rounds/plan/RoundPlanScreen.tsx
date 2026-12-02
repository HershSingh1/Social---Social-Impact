// Figma: 4223:5688 3.7 Plan Details & RSVP · 4193:3675 Plan who's going · 4193:3886 Plan get tickets · 4230:6874 Plan share
// The plan a round's vote confirmed: photo, when, where with directions, tickets, About, Yes / Maybe / No through
// respond_v2, the reply counts (No reply kept apart from Maybe) and the review region. usePlan keeps it live, so two
// devices converge on the same revision; a stale answer refetches and asks again.
import Feather from '@expo/vector-icons/Feather';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type ComponentProps } from 'react';
import { Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate, formatMoney, formatTimeRange, joinMeta } from '@/lib/format';
import { AvatarStack, Avatar, Empty, ErrorState, Loading, Overline, RefreshNotice, Sheet, Tag } from '@/ui';
import { color, inset, minTap, opacity, radius, screenGradient, shadow, size, space, type } from '@/ui/theme';
import { createLink, planLinkUrl } from '../../plans/invites';
import { planKey, type Plan } from '../../plans/plan';
import { usePlan } from '../../plans/usePlan';
import { RoundCommandError } from '../availability/api';
import type { Id, Reply } from '../contract';
import { countReplies, respondErrorMessage, respondV2, safeTicketUrl, usePlanListing, usePlanRound, type PlanListing } from './api';

type Props = { viewerId: Id; roundId: Id; onBack: () => void };
type Answer = 'going' | 'maybe' | 'cant_go';
const ANSWERS: { value: Answer; label: string }[] = [{ value: 'going', label: 'Yes' }, { value: 'maybe', label: 'Maybe' }, { value: 'cant_go', label: 'No' }];
const GROUPS: { label: string; statuses: string[] }[] = [
  { label: 'Going', statuses: ['going'] }, { label: 'Maybe', statuses: ['maybe'] }, { label: 'Can’t go', statuses: ['cant_go'] },
  { label: 'No reply', statuses: ['awaiting', 'needs_reconfirm'] },
];
// Figo screens show the viewer's own clock (AGENTS.md rule 4).
const viewerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function RoundPlanScreen({ viewerId, roundId, onBack }: Props) {
  const round = usePlanRound(viewerId, roundId);
  if (round.data?.plan_id) return <PlanBody viewerId={viewerId} planId={round.data.plan_id} onBack={onBack} />;
  return <SafeAreaView style={styles.screen}>
    <Circle icon="chevron-left" label="Back" onPress={onBack} />
    {round.isPending ? <Loading label="Loading the plan…" />
      : round.error ? <ErrorState title="Couldn’t load the plan" message="Check your connection and try again."
        onRetry={async () => { await round.refetch(); }} />
        : <Empty icon="calendar" title="No plan yet" description="This plan is made when the vote closes with a winner." />}
  </SafeAreaView>;
}

function PlanBody({ viewerId, planId, onBack }: { viewerId: Id; planId: Id; onBack: () => void }) {
  const plan = usePlan(planId);
  const listing = usePlanListing(plan.data?.experienceId ?? null);
  if (!plan.data) return <SafeAreaView style={styles.screen}>
    <Circle icon="chevron-left" label="Back" onPress={onBack} />
    {plan.error ? <ErrorState title="Couldn’t load the plan" message="Check your connection and try again."
      onRetry={async () => { await plan.refetch(); }} /> : <Loading label="Loading the plan…" />}
  </SafeAreaView>;
  return <Ready viewerId={viewerId} plan={plan.data} listing={listing.data ?? null} onBack={onBack}
    refreshFailed={plan.isRefetchError} onRefresh={async () => { await plan.refetch(); }} />;
}

function Ready({ viewerId, plan, listing, onBack, refreshFailed, onRefresh }: {
  viewerId: Id; plan: Plan; listing: PlanListing | null; onBack: () => void; refreshFailed: boolean; onRefresh: () => Promise<void>;
}) {
  const client = useQueryClient();
  const [pending, setPending] = useState<Answer | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  // Read once per mount; the server refuses an answer after the start anyway (answers_locked).
  const [openedAt] = useState(() => Date.now());
  const rev = plan.current;
  const zone = viewerZone();
  const statuses = plan.invitees.map(i => i.status as string);
  const counts = countReplies(statuses);
  const noReply = counts.awaiting + counts.needs_reconfirm;
  const mine = plan.invitees.find(i => i.userId === viewerId);
  const shown = pending ?? (mine?.status as Reply | undefined);
  const isOrganizer = plan.organizerId === viewerId;
  const open = plan.state === 'sent' && Date.parse(rev.startAt) > openedAt;
  const price = rev.price.kind === 'free' ? 'Free' : rev.price.kind === 'unknown' ? null : formatMoney({ min: rev.price.min, max: rev.price.max }, { unit: 'each' });
  const ticketUrl = safeTicketUrl(listing?.booking_url);
  const address = listing?.address ?? null;
  const summary = joinMeta([`${counts.going} going`, counts.maybe > 0 && `${counts.maybe} maybe`,
    counts.cant_go > 0 && `${counts.cant_go} can’t go`, noReply > 0 && `${noReply} no reply`]);

  async function answer(status: Answer) {
    if (pending || shown === status) return;
    setPending(status);
    setNotice(null);
    try {
      await respondV2({ plan_id: plan.id, revision: rev.revision, status });
      await client.invalidateQueries({ queryKey: planKey(plan.id) });
    } catch (error) {
      const code = error instanceof RoundCommandError ? error.command.code : 'unknown';
      setNotice(respondErrorMessage(code));
      // A newer revision means the details changed under the person; reread before they answer again.
      if (code === 'stale_revision') await onRefresh();
    } finally {
      setPending(null);
    }
  }

  async function share() {
    const when = `${formatDate(rev.startAt, { timeZone: zone })}, ${formatTimeRange(rev.startAt, rev.endAt, { timeZone: zone, style: 'full' })}`;
    const link = isOrganizer ? ` ${planLinkUrl(await createLink(plan.id))}` : '';
    await Share.share({ message: `${plan.name} · ${when}${link}` });
  }

  return <SafeAreaView style={styles.screen} edges={['bottom']}>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        {listing?.image_url && !imageFailed
          ? <Image source={{ uri: listing.image_url }} style={styles.heroImage} accessibilityLabel={`${plan.name} photo`}
            onError={() => setImageFailed(true)} />
          : <View style={[styles.heroImage, styles.placeholder]} />}
        <Circle icon="chevron-left" label="Back" onPress={onBack} />
        <Circle icon="share" label="Share plan" onPress={() => { void share(); }} right />
      </View>
      <View style={styles.body}>
        {refreshFailed && <RefreshNotice onRetry={onRefresh} />}
        <Tag label={plan.state === 'cancelled' ? 'Cancelled' : 'Confirmed by group vote'} variant="dark" />
        <Text accessibilityRole="header" style={type.title1}>{plan.name}</Text>
        <InfoRow icon="calendar" title={`${formatDate(rev.startAt, { timeZone: zone })} · ${formatTimeRange(rev.startAt, rev.endAt, { timeZone: zone, style: 'full' })}`} />
        <InfoRow icon="map-pin" title={rev.meetingPoint} detail={joinMeta([address, listing?.area])}
          action={address ? { label: 'Directions', onPress: () => Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(address)}`) } : undefined} />
        <InfoRow icon="tag" title={joinMeta([ticketUrl ? 'Get tickets' : 'Tickets', price])}
          detail={ticketUrl ? undefined : listing?.provider_name ? `Book with ${listing.provider_name}` : 'No ticket link for this one'}
          onPress={ticketUrl ? () => Linking.openURL(ticketUrl) : undefined} />
        <Text accessibilityRole="header" style={type.title2}>About</Text>
        <Text style={styles.callout}>{listing?.description?.trim() || 'Details from the listing aren’t available.'}</Text>

        {open && <>
          <Overline accessibilityRole="header">Are you going?</Overline>
          <View style={styles.segmented} accessibilityRole="radiogroup">
            {ANSWERS.map(a => {
              const active = shown === a.value;
              const blocked = isOrganizer && a.value !== 'going';
              return <Pressable key={a.value} accessibilityRole="radio" accessibilityLabel={a.label}
                accessibilityState={{ checked: active, disabled: blocked || !!pending, busy: pending === a.value }}
                accessibilityHint={blocked ? 'The organizer stays Going' : undefined}
                disabled={blocked || !!pending} onPress={() => { void answer(a.value); }} style={styles.segmentHit}>
                <View style={[styles.segment, active && styles.segmentActive, blocked && styles.dim]}>
                  <Text style={[type.subhead, { color: active ? color.text : color.textSecondary }]}>{a.label}</Text>
                </View>
              </Pressable>;
            })}
          </View>
        </>}
        {notice && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}

        <Pressable accessibilityRole="button" accessibilityLabel={`Who’s going: ${summary}`} onPress={() => setRosterOpen(true)}
          style={styles.roster}>
          <AvatarStack people={plan.invitees.slice(0, 4).map(i => ({ id: i.userId, name: i.name, uri: i.avatar }))} />
          <Text style={[styles.callout, styles.flex]}>{summary}</Text>
          <Feather name="chevron-right" size={size.mapIcon} color={color.textSecondary} />
        </Pressable>

        <Overline accessibilityRole="header">Reviews</Overline>
        <View style={styles.reviews}><Text style={styles.callout}>No reviews yet.</Text></View>
      </View>
    </ScrollView>
    <Sheet title="Who’s going" visible={rosterOpen} onClose={() => setRosterOpen(false)}>
      {GROUPS.map(g => {
        const people = plan.invitees.filter(i => g.statuses.includes(i.status));
        if (people.length === 0) return null;
        return <View key={g.label} style={styles.group}>
          <Overline accessibilityRole="header">{`${g.label} · ${people.length}`}</Overline>
          {people.map(p => <View key={p.userId} style={styles.person}>
            <Avatar name={p.name} uri={p.avatar} size="sm" />
            <Text style={type.body}>{p.userId === viewerId ? `${p.name} (you)` : p.name}</Text>
          </View>)}
        </View>;
      })}
    </Sheet>
  </SafeAreaView>;
}

type FeatherName = ComponentProps<typeof Feather>['name'];

function Circle({ icon, label, onPress, right = false }: { icon: FeatherName; label: string; onPress: () => void; right?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.circleHit, right ? styles.right : styles.left]}>
    <View style={styles.circle}><Feather name={icon} size={size.mapIcon} color={color.text} /></View>
  </Pressable>;
}

function InfoRow({ icon, title, detail, action, onPress }: {
  icon: FeatherName; title: string; detail?: string; action?: { label: string; onPress: () => void }; onPress?: () => void;
}) {
  const row = <View style={styles.infoRow}>
    <View style={styles.tile}><Feather name={icon} size={size.mapIcon} color={color.text} /></View>
    <View style={styles.flex}>
      <Text style={type.bodyStrong}>{title}</Text>
      {detail ? <Text style={styles.caption}>{detail}</Text> : null}
    </View>
    {action && <Pressable accessibilityRole="link" accessibilityLabel={action.label} onPress={action.onPress} style={styles.linkHit}>
      <Text style={type.subhead}>{action.label}</Text>
    </Pressable>}
    {onPress && <Feather name="chevron-right" size={size.mapIcon} color={color.textSecondary} />}
  </View>;
  return onPress
    ? <Pressable accessibilityRole="link" accessibilityLabel={title} onPress={onPress}>{row}</Pressable>
    : <View accessible={!action} accessibilityLabel={joinMeta([title, detail])}>{row}</View>;
}

const HERO = 210;
const CIRCLE = 40;
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingBottom: space.xxl },
  hero: { height: HERO, backgroundColor: color.muted },
  heroImage: { width: '100%', height: '100%' },
  placeholder: { backgroundColor: color.orangeSoft },
  circleHit: { position: 'absolute', top: space.xxl, minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  left: { left: space.lg },
  right: { right: space.lg },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, backgroundColor: color.bg, alignItems: 'center',
    justifyContent: 'center', boxShadow: [...shadow.card] },
  body: { paddingHorizontal: inset.screen, paddingTop: space.md, gap: space.md },
  flex: { flex: 1, gap: space.xxs },
  callout: { ...type.callout, color: color.textSecondary },
  caption: { ...type.caption, color: color.textSecondary },
  infoRow: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  linkHit: { minHeight: minTap, minWidth: minTap, justifyContent: 'center' },
  segmented: { flexDirection: 'row', gap: space.xxs, padding: space.xxs + 1, borderRadius: radius.sm, backgroundColor: color.muted },
  segmentHit: { flex: 1, minHeight: minTap, justifyContent: 'center' },
  segment: { minHeight: size.buttonCompact + space.xs, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: color.bg, boxShadow: [...shadow.card] },
  dim: { opacity: opacity.disabled },
  notice: { ...type.callout, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: radius.md },
  roster: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, padding: space.md,
    backgroundColor: color.bg, borderRadius: radius.lg, boxShadow: [...shadow.card] },
  reviews: { padding: space.lg, backgroundColor: color.bg, borderRadius: radius.lg },
  group: { gap: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
});
