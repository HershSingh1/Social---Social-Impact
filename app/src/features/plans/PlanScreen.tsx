// Figma: 4223:5688 3.7 Plan Details & RSVP and 4371:22433 (a proposed plan) (Drafts · Claude): photo with Back, Share
// and •••, the vote or Proposed tag, icon rows for when, where and tickets, About, "Are you going?" with Yes / Maybe / No,
// the who's-going row and reviews. Every plan opens here, whether a round's vote, a pick or the catalog made it (F06).
// ••• (4387:9667) holds Add to calendar, Edit plan (4387:9791) and Cancel plan (4387:9904, 4387:10010). The organizer's
// other tools aren't on 3.7, so they sit under "Manage plan" below the who's-going row.
import { useQueryClient } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Avatar, Button, Card, Empty, ErrorState, Label, Loading, Overline, Sheet, Tag } from '../../ui';
import { color, inset, minTap, radius, screenGradient, space, type } from '../../ui/theme';
import { logEvent } from '../../lib/analytics';
import { joinMeta } from '../../lib/format';
import { formatClock, formatWhen, zoneLabel } from '../../lib/time';
import { bookingText, countRsvps, planKey, PlanUnavailable, priceText, respond, RespondRefused, statusLabel, type RsvpStatus } from './plan';
import { CancelPlanSheet } from './CancelPlanSheet';
import { cancelledLine } from './cancel';
import { CalendarAdded, CalendarUpdateNotice, useSaved as useCalendarSaved } from '../calendar/PlanCalendar';
import { PlanMenu } from './PlanMenu';
import { BookingNotice } from '../discovery/BookingNotice';
import { discardDraft } from './draft';
import { EditPlanSheet } from './EditPlanSheet';
import { NudgePanel } from '../notifications/NudgePanel';
import { InviteesPanel } from './InviteesPanel';
import { OutingPrompts } from '../outings/OutingPrompts';
import { AlbumSection } from '../album/AlbumSection';
import { PublicReviews } from '../reviews';
import { safeTicketUrl } from '../rounds/plan/api';
import { RepeatControl } from './RepeatControl';
import { DisclosureRow, HeroButton, InfoRow, PlanHero, planStyles, RosterRow, Segmented, sharePlan } from './PlanParts';
import { sessionNoLongerListed, usePlanListing } from './listing';
import { ReconfirmBanner } from './ReconfirmBanner';
import { priceChangeLine, usePlanUpdated } from './updated';
import { usePlan } from './usePlan';

/** `fromVote`: a round's vote confirmed this plan, which the tag says. */
type Props = { planId: string; viewerId: string; justSent?: boolean; fromVote?: boolean; onBack?: () => void };
type Answer = 'going' | 'maybe' | 'cant_go';
const ANSWERS: { value: Answer; label: string }[] = [{ value: 'going', label: 'Yes' }, { value: 'maybe', label: 'Maybe' }, { value: 'cant_go', label: 'No' }];

const saveFailed = (error: unknown) => error instanceof RespondRefused ? error.message
  : 'Couldn’t save your answer. Your previous answer still stands. Tap again to retry.';

const ROSTER: { label: string; status: RsvpStatus }[] = [
  { label: 'Going', status: 'going' }, { label: 'Maybe', status: 'maybe' }, { label: 'Can’t go', status: 'cant_go' },
  { label: 'No reply', status: 'awaiting' }, { label: 'Needs reconfirmation', status: 'needs_reconfirm' },
];

/** A shared link opened cold has nothing to go back to, so Back lands on Plans. */
function goBack(toHome = false) {
  // Just sent: Back goes to Home, not to the activity the plan was started from.
  if (toHome) router.replace('/' as Href);
  else if (router.canGoBack()) router.back();
  else router.replace('/plan' as Href);
}

function Shell({ children }: { children: ReactNode }) {
  return <SafeAreaView style={styles.screen}>
    <HeroButton icon="chevron-left" label="Back" onPress={() => goBack()} />
    <View style={styles.state}>{children}</View>
  </SafeAreaView>;
}

export function PlanScreen({ planId, viewerId, justSent, fromVote, onBack }: Props) {
  const query = usePlan(planId);
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [managing, setManaging] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [pending, setPending] = useState<Answer | null>(null);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const retry = () => { void query.refetch(); };
  const refresh = () => queryClient.invalidateQueries({ queryKey: planKey(planId) });
  const updated = usePlanUpdated(query.data, viewerId);
  const listing = usePlanListing(query.data?.experienceId).data;
  const calendarCopy = useCalendarSaved(viewerId, planId);
  // An invitee opening the plan counts as viewing the invite; the organizer opening their own plan does not.
  const organizerId = query.data?.organizerId;
  useEffect(() => {
    if (organizerId && organizerId !== viewerId) logEvent('invite_viewed', { plan_id: planId });
  }, [planId, organizerId, viewerId]);

  if (query.isPending) return <Shell><Loading label="Loading the plan…" /></Shell>;
  if (query.error instanceof PlanUnavailable) {
    return <Shell><Empty title="This plan isn’t available to you" description="Only people invited to a plan can see it." /></Shell>;
  }
  if (!query.data) return <Shell><ErrorState message="Couldn’t load this plan." onRetry={retry} /></Shell>;

  const plan = query.data;
  const rev = plan.current;
  const me = plan.invitees.find(i => i.userId === viewerId);
  const counts = countRsvps(plan.invitees);
  // Judged at the last read (at most 30 s old); the server locks answers at the start time either way.
  const started = new Date(rev.startAt).getTime() <= query.dataUpdatedAt;
  const ended = new Date(rev.endAt).getTime() <= query.dataUpdatedAt;
  const isOrganizer = plan.organizerId === viewerId;
  const organizerName = plan.invitees.find(i => i.userId === plan.organizerId)?.name;
  const sent = plan.state === 'sent';
  const cancelled = plan.state === 'cancelled';
  // Adding to a calendar is for anyone invited who hasn't declined; it never changes the answer (P1-03).
  const calendarOk = me !== undefined && me.status !== 'cant_go';
  const canAddToCalendar = calendarOk && sent && !ended && calendarCopy.ready && !calendarCopy.saved;
  const canEdit = sent && isOrganizer && !started;
  const canCancel = sent && isOrganizer && !ended;
  const leave = () => onBack ? onBack() : goBack(justSent);
  const ticketUrl = safeTicketUrl(listing?.bookingUrl);
  const address = listing?.address ?? null;
  const about = listing?.description?.trim();
  // 4371:22433: a plan nobody voted on says who proposed it.
  const origin = fromVote || plan.pickId ? 'Confirmed by group vote'
    : isOrganizer ? 'Proposed by you' : organizerName ? `Proposed by ${organizerName}` : null;
  const tags = [!cancelled && origin, updated && sent && 'Updated', ended && sent && 'Ended',
    cancelled && 'Cancelled'].filter((t): t is string => typeof t === 'string');
  const summary = joinMeta([`${counts.going} going`, counts.maybe > 0 && `${counts.maybe} maybe`, counts.awaiting > 0 && `${counts.awaiting} no reply`,
    counts.cant_go > 0 && `${counts.cant_go} can’t go`, counts.needs_reconfirm > 0 && `${counts.needs_reconfirm} need to reconfirm`]);
  const countsLabel = `${counts.going} going, ${counts.maybe} maybe, ${counts.awaiting} awaiting reply, ${counts.cant_go} can’t go, ${counts.needs_reconfirm} need to reconfirm`;

  // Throws, so the reconfirm banner can say what went wrong under its own buttons.
  async function save(status: Answer) {
    try { await respond(plan.id, rev.revision, status); }
    finally { await refresh(); }
  }

  // Not optimistic: the control keeps the saved answer until the server takes the new one.
  async function answer(status: Answer) {
    if (pending || me?.status === status) return;
    setPending(status);
    setAnswerError(null);
    try { await save(status); }
    catch (error) { setAnswerError(saveFailed(error)); }
    finally { setPending(null); }
  }

  return <SafeAreaView style={styles.screen} edges={['bottom']}>
    <ScrollView contentContainerStyle={styles.content}>
      <PlanHero name={plan.name} imageUrl={listing?.imageUrl} onBack={leave} onShare={() => { void sharePlan(plan, isOrganizer); }}
        onMore={canAddToCalendar || canEdit || canCancel ? () => setMenuOpen(true) : undefined} />
      <View style={planStyles.body}>
        {justSent && <Label accessibilityRole="alert" style={styles.banner}>Invitations sent</Label>}
        {query.isError && <ErrorState message="Couldn’t refresh this plan. Showing what we loaded last." onRetry={retry} />}
        {tags.length > 0 && <View style={styles.tags}>{tags.map(t => <Tag key={t} label={t} variant="dark" />)}</View>}
        <Text accessibilityRole="header" style={type.title1}>{plan.name}</Text>
        {cancelled && <Label accessibilityRole="alert" style={type.bodyStrong}>{cancelledLine(organizerName, plan.cancelReason)}</Label>}
        {sent && (isOrganizer || me?.status === 'going') && <OutingPrompts planId={plan.id} planName={plan.name}
          userId={viewerId} endAt={rev.endAt} now={query.dataUpdatedAt} isOrganizer={isOrganizer} isGoing={me?.status === 'going'} />}

        <InfoRow icon="calendar" title={`${formatWhen(rev.startAt)}–${formatClock(rev.endAt)}`} detail={zoneLabel(new Date(rev.startAt))} />
        <InfoRow icon="map-pin" title={rev.meetingPoint} detail={joinMeta([address, listing?.area])}
          action={address ? { label: 'Directions', onPress: () => { void Linking.openURL(`https://maps.apple.com/?q=${encodeURIComponent(address)}`); } } : undefined} />
        {/* An own idea has no listing, so no price or tickets to show. */}
        {!plan.ownIdea && <InfoRow icon="tag" title={joinMeta([ticketUrl ? 'Get tickets' : 'Tickets', priceText(rev.price)])}
          detail={joinMeta([priceChangeLine(rev.price), bookingText(rev.bookingRequired)])}
          onPress={ticketUrl ? () => { void Linking.openURL(ticketUrl); } : undefined} />}
        {rev.note ? <InfoRow icon="pen-line" title="Note from the organizer" detail={rev.note} /> : null}
        {rev.bookingRequired === true && <BookingNotice required providerName={listing?.providerName} url={listing?.bookingUrl} />}
        {about ? <>
          <Text accessibilityRole="header" style={type.title2}>About</Text>
          <Text style={planStyles.callout}>{about}</Text>
        </> : null}

        {sent && isOrganizer && !started && sessionNoLongerListed(listing, rev.startAt) && <Card>
          <Label accessibilityRole="alert" style={type.headline}>Warning: this time isn’t a listed session</Label>
          <Label>The start time of this plan no longer matches any session the listing shows. The plan still stands, but check with the provider.</Label>
          <Button label="Change session" variant="secondary" onPress={() => setEditing(true)} />
          <Button label="Cancel plan" variant="secondary" onPress={() => setCancelling(true)} />
        </Card>}
        {sent && me?.status === 'needs_reconfirm' && !started && (() => {
          const was = plan.revisions.find(r => r.revision === me.answeredRevision);
          return was ? <ReconfirmBanner was={was} now={rev} onAnswer={save} errorMessage={saveFailed} /> : null;
        })()}
        {calendarOk && (sent || cancelled) && <CalendarUpdateNotice plan={plan} userId={viewerId} />}

        {sent && me && <View style={styles.section}>
          <Overline accessibilityRole="header">Are you going?</Overline>
          {started ? <Label>This plan has started, so answers are closed.</Label> : <>
            <Segmented selected={me.status as Answer} busy={pending} onSelect={value => { void answer(value); }}
              options={ANSWERS.map(a => isOrganizer && a.value !== 'going' ? { ...a, disabled: true, hint: 'The organizer stays Going' } : a)} />
            {isOrganizer && <Label style={planStyles.caption}>You’re organizing, so you’re going.</Label>}
          </>}
          {answerError && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{answerError}</Label>}
        </View>}
        {cancelled && me && !isOrganizer && <View style={styles.section}>
          <Overline accessibilityRole="header">Are you going?</Overline>
          <Label>Answers are closed because this plan was cancelled. Your answer: {statusLabel[me.status]}</Label>
          <Segmented disabled selected={me.status as Answer} onSelect={() => {}} options={ANSWERS} />
        </View>}
        {calendarCopy.saved && sent && !ended && <CalendarAdded calendarTitle={calendarCopy.saved.calendarTitle} />}

        {sent && ended && plan.groupId && <>
          <Button label="Plan again" onPress={() => router.push(`/plan/again?plan=${plan.id}` as never)} />
          <Label style={planStyles.caption}>Plan again starts a new draft with the same activity and the same people. Answers, votes and bookings don’t carry over.</Label>
        </>}
        {cancelled && isOrganizer && plan.groupId && plan.experienceId && (
          <Button label="Start a new plan from it" variant="secondary" onPress={async () => {
            // A fresh draft: nothing from this plan, not even an old saved draft for the same activity, carries over.
            await discardDraft({ groupId: plan.groupId!, experienceId: plan.experienceId! });
            router.push(`/plan/new?group=${plan.groupId}&experience=${plan.experienceId}`);
          }} />
        )}

        <RosterRow summary={summary} label={`Who’s going: ${countsLabel}`} onPress={() => setRosterOpen(true)}
          people={plan.invitees.map(i => ({ id: i.userId, name: i.name, uri: i.avatar }))} />

        {sent && isOrganizer && <DisclosureRow icon="sliders-horizontal" title="Manage plan" open={managing} onToggle={() => setManaging(m => !m)}>
          <RepeatControl planId={plan.id} rule={plan.repeatRule ?? null} onSaved={() => { void refresh(); }} />
          <InviteesPanel plan={plan} readAt={query.dataUpdatedAt} />
          {!started && <NudgePanel planId={plan.id} organizerName={organizerName ?? 'The organizer'}
            awaiting={plan.invitees.filter(i => i.status === 'awaiting' && !i.isOrganizer).map(i => ({ userId: i.userId, name: i.name, avatar: i.avatar }))} />}
        </DisclosureRow>}

        {plan.experienceId && <PublicReviews experienceId={plan.experienceId} />}
        {sent && ended && me && <AlbumSection planId={plan.id} userId={viewerId} groupName={null} hasGroup={Boolean(plan.groupId)}
          invitees={plan.invitees.map(i => ({ userId: i.userId, name: i.name }))} />}
      </View>
    </ScrollView>

    <PlanMenu plan={plan} userId={viewerId} visible={menuOpen} onClose={() => setMenuOpen(false)} canAddToCalendar={canAddToCalendar}
      onEdit={canEdit ? () => setEditing(true) : undefined} onCancel={canCancel ? () => setCancelling(true) : undefined} />
    {editing && canEdit && <EditPlanSheet plan={plan} visible onClose={() => setEditing(false)}
      onSaved={() => { setEditing(false); void refresh(); }} />}
    {cancelling && canCancel && <CancelPlanSheet planId={plan.id} organizerName={organizerName ?? 'You'}
      invited={plan.invitees.length} visible onClose={() => setCancelling(false)}
      onCancelled={() => { setCancelling(false); void refresh(); }} />}
    <Sheet title="Who’s going" visible={rosterOpen} onClose={() => setRosterOpen(false)}>
      {ROSTER.map(g => {
        const people = plan.invitees.filter(i => i.status === g.status);
        if (people.length === 0) return null;
        return <View key={g.status} style={styles.section}>
          <Overline accessibilityRole="header">{`${g.label} · ${people.length}`}</Overline>
          {people.map(p => <View key={p.userId} style={styles.person} accessible
            accessibilityLabel={`${p.name}${p.isOrganizer ? ', organizer' : ''}: ${statusLabel[p.status]}`}>
            <Avatar name={p.name} uri={p.avatar} size="sm" />
            <Text style={type.body}>{`${p.name}${p.userId === viewerId ? ' (you)' : ''}${p.isOrganizer ? ' · organizer' : ''}`}</Text>
          </View>)}
        </View>;
      })}
    </Sheet>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingBottom: space.xxl },
  state: { flex: 1, paddingTop: space.xxl + minTap, paddingHorizontal: inset.screen },
  banner: { ...type.bodyStrong, color: color.text, backgroundColor: color.greenSoft, padding: space.md, borderRadius: radius.md },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  section: { gap: space.sm },
  notice: { ...type.callout, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: radius.md },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap },
});
