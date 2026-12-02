// Figma: 4169:333 4.4 Event detail, 4196:4495 saved, 4197:3475 directions, 4196:4602 add to calendar (not built: C1)
// (file 2kbelG2zUMSgjLrSy0YLUF). Plan this opens 4223:6063 Send to group (PlanThisSheet). Reviews: 4171:1747, 4229:7065.
import { useQuery } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, type Href, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ErrorState, Label, Loading, Tag } from '@/ui';
import { color, inset, minTap, radius, shadow, space, type } from '@/ui/theme';
import { useAuth } from '@/features/auth';
import { WantToDo } from '@/features/bucket/WantToDo';
import { HostRow } from '@/features/publish/HostRow';
import { PublicReviews } from '@/features/reviews';
import { logEvent } from '@/lib/analytics';
import { formatDuration, formatMoney, joinMeta } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { InterestRoster } from './InterestRoster';
import { BookingNotice } from './BookingNotice';
import { LocalSpotOwner } from './LocalSpotOwner';
import { LocalSpotTags } from './localSpots';
import { cardPrice } from './catalog';
import { PlanThisSheet } from './PlanThisSheet';
import { SaveSheet } from './SaveSheet';
import { ReportListingSheet } from './ReportListingSheet';
import { isSavedAnywhere, useSaves } from './saves';
import {
  type Experience, formatCheckedOn, formatLocation, formatPrice, formatTiming, sourceUrl,
} from './experience';

const selection = 'id,name,category,description,area,image_url,address,provider_name,price_kind,price_min,price_max,timing_kind,sessions,hours_text,duration_min,meeting_point,booking_required,booking_url,source,checked_on,status,origin,added_by,host_id';

async function loadExperience(id: string) {
  const { data, error } = await supabase.from('experiences').select(selection).eq('id', id).maybeSingle();
  if (error) throw error;
  return data as Experience | null;
}

// Text formats 4212:5070: the tag is the compact price ("Free", "$18", "$5–10"), the price row adds "per person".
// Unknown prices keep the feature's "check the source" wording, never "$0".
function priceTexts(experience: Experience) {
  const money = experience.price_kind === 'unknown' ? null
    : formatMoney({ min: experience.price_kind === 'free' ? 0 : experience.price_min, max: experience.price_max });
  if (!money) return { tag: 'Price unknown', row: formatPrice(experience) };
  if (experience.price_kind === 'estimated') return { tag: 'Estimated', row: `About ${money} per person` };
  return { tag: money, row: money === 'Free' ? money : `${money} per person` };
}

function InfoRow({ icon, title, detail, action }: { icon: string; title: string; detail: string; action?: { label: string; onPress: () => void } }) {
  return <View style={styles.infoRow}>
    <View style={styles.iconTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text maxFontSizeMultiplier={1} style={styles.icon}>{icon}</Text>
    </View>
    <View style={styles.infoText}><Label style={type.subhead}>{title}</Label><Label style={type.caption}>{detail}</Label></View>
    {action && <Button label={action.label} variant="text" size="compact" onPress={action.onPress} />}
  </View>;
}

/** Apple Maps directions to the venue, or null when we have no address to send (4197:3475). */
export function directionsUrl(experience: Pick<Experience, 'address' | 'meeting_point'>): string | null {
  const place = experience.address?.trim() || experience.meeting_point?.trim();
  return place ? `https://maps.apple.com/?daddr=${encodeURIComponent(place)}` : null;
}

/** Back returns to the screen that opened Detail, so Discover keeps its search, filters and map. A shared link
 * opened cold has nothing to go back to, so it lands on Discover. */
export function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/discover' as Href);
}

function BackButton() {
  return <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack} style={styles.backHit}>
    <View style={styles.backCircle}><Label style={type.title2}>‹</Label></View>
  </Pressable>;
}

function SaveButton({ saved, onPress }: { saved: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Saved. Change where this is saved' : 'Save this activity'}
    onPress={onPress} style={styles.saveHit}>
    <View style={styles.backCircle}><Label style={type.title2}>{saved ? '★' : '☆'}</Label></View>
  </Pressable>;
}

export function ExperienceDetail({ experience, userId }: { experience: Experience; userId?: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  const saves = useSaves(userId);
  const saved = !!userId && !!saves.data && isSavedAnywhere(saves.data, userId, experience.id);
  useEffect(() => {
    if (experience.status === 'published') logEvent('experience_viewed', { experience_id: experience.id });
  }, [experience.id, experience.status]);
  const price = priceTexts(experience);
  const timing = formatTiming(experience);
  const url = sourceUrl(experience.source);
  const location = formatLocation(experience);
  const meetingPoint = experience.meeting_point?.trim() || experience.address?.trim() || 'Meeting point shared by provider';
  const directions = directionsUrl(experience);

  if (experience.status !== 'published') return <View style={styles.removed}>
    <BackButton /><Label accessibilityRole="header" style={type.title1}>This listing was removed</Label>
    <Label>Existing plans still keep the activity details that were originally sent.</Label>
  </View>;

  return <View style={styles.flex}>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        {experience.image_url && !imageFailed
          ? <Image source={{ uri: experience.image_url }} resizeMode="cover" style={styles.heroImage}
            accessibilityLabel={`${experience.name} photo`} onError={() => setImageFailed(true)} />
          : <View style={styles.heroPlaceholder} accessible accessibilityRole="image"
            accessibilityLabel={`${experience.category} placeholder image`}>
            <Label style={type.title1}>{experience.category}</Label>
          </View>}
        <BackButton />
        {userId && <SaveButton saved={saved} onPress={() => setSaveOpen(true)} />}
      </View>

      <View style={styles.body}>
        <View style={styles.tags}><Tag label={experience.category} /><Tag label={price.tag} variant="outline" /></View>
        <LocalSpotTags item={experience} />
        {experience.origin === 'local_spot' && <Tag label="Premium" variant="outline" />}
        <Label accessibilityRole="header" style={type.title1}>{experience.name}</Label>
        <InfoRow icon="◷" title={timing.label} detail={timing.detail} />
        {timing.sessions.length > 0 && <View style={styles.tags}>{timing.sessions.map(session => <Tag key={session} label={session} />)}</View>}
        <InfoRow icon="⌖" title={location}
          detail={directions ? `Meeting point: ${meetingPoint}` : 'Directions open once the address is checked.'}
          action={directions ? { label: 'Directions', onPress: () => { void Linking.openURL(directions); } } : undefined} />
        <InfoRow icon="$" title={price.row} detail={`Duration: ${formatDuration(experience.duration_min) ?? 'varies'}`} />
        {experience.host_id && <HostRow hostId={experience.host_id} />}
        {userId && <InterestRoster experienceId={experience.id} userId={userId} />}
        {userId && <WantToDo experienceId={experience.id} experienceName={experience.name} userId={userId} />}

        <Card variant="default"><Label style={type.headline}>About</Label><Label>{experience.description.trim() || 'Description being checked.'}</Label></Card>
        {userId && <PublicReviews experienceId={experience.id} />}
        <BookingNotice required={experience.booking_required} providerName={experience.provider_name}
          url={experience.booking_url || url} />
        {userId && experience.origin === 'local_spot' && experience.added_by === userId && <LocalSpotOwner experienceId={experience.id} />}
        <Card variant="default">
          <Label style={type.headline}>Source</Label>
          <Label>{experience.provider_name || 'Source listing'}</Label>
          <Label style={type.caption}>{formatCheckedOn(experience.checked_on)}</Label>
          {url && <View style={styles.inlineButton}><Button label="View source" variant="text" size="compact"
            onPress={async () => { await Linking.openURL(url); }} /></View>}
          {userId && <View style={styles.inlineButton}><Button label="Report outdated info" variant="text" size="compact"
            onPress={() => setReportOpen(true)} /></View>}
        </Card>
      </View>
    </ScrollView>

    {userId && <View style={styles.footer}>
      <Button label={saved ? 'Saved' : 'Save'} accessibilityLabel={saved ? 'Saved. Change where this is saved' : 'Save'}
        variant="secondary" onPress={() => setSaveOpen(true)} />
      <View style={styles.action}><Button label="Plan this" onPress={() => setPlanOpen(true)} /></View>
    </View>}
    {userId && <SaveSheet visible={saveOpen} onClose={() => setSaveOpen(false)} experienceId={experience.id} experienceName={experience.name} userId={userId} />}
    {userId && planOpen && <PlanThisSheet onClose={() => setPlanOpen(false)} userId={userId} experience={experience}
      summary={joinMeta([timing.sessions[0] ?? timing.label, cardPrice(experience)])} />}
    <ReportListingSheet experienceId={experience.id} visible={reportOpen} onClose={() => setReportOpen(false)} />
  </View>;
}

export default function ExperienceDetailScreen() {
  const { session } = useAuth();
  const params = useLocalSearchParams<{ id?: string | string[] }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const query = useQuery({ queryKey: ['experience', id], enabled: Boolean(id), queryFn: () => loadExperience(id!) });
  return <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
    {!id ? <ErrorState message="This activity link is incomplete." onRetry={goBack} />
      : query.isLoading ? <Loading label="Loading activity…" />
        : query.error ? <ErrorState message="Couldn’t load this activity." onRetry={async () => { await query.refetch(); }} />
          : query.data ? <ExperienceDetail experience={query.data} userId={session?.user.id} />
            : <View style={styles.removed}><BackButton /><Label accessibilityRole="header" style={type.title1}>This listing was removed</Label></View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, screen: { flex: 1, backgroundColor: color.surface },
  content: { paddingBottom: space.xl }, hero: { height: 210, backgroundColor: color.muted },
  heroImage: { width: '100%', height: '100%' },
  heroPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: inset.screen, backgroundColor: color.orangeSoft },
  backHit: { position: 'absolute', top: space.md, left: space.lg, minWidth: minTap, minHeight: minTap, justifyContent: 'center' },
  saveHit: { position: 'absolute', top: space.md, right: space.lg, minWidth: minTap, minHeight: minTap, alignItems: 'flex-end', justifyContent: 'center' },
  backCircle: { width: 40, height: 40, borderRadius: 20, backgroundColor: color.bg, alignItems: 'center', justifyContent: 'center', boxShadow: [...shadow.card] },
  body: { paddingHorizontal: inset.screen, paddingTop: space.md, gap: space.md },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  infoRow: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md },
  iconTile: { width: 36, height: 36, borderRadius: radius.sm, borderWidth: 1, borderColor: color.orange, backgroundColor: color.orangeSoft, alignItems: 'center', justifyContent: 'center' },
  icon: { ...type.headline, color: color.text }, infoText: { flex: 1, gap: space.xxs },
  inlineButton: { alignSelf: 'flex-start' },
  footer: { flexDirection: 'row', gap: space.sm, paddingHorizontal: inset.screen, paddingTop: space.md, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  action: { flex: 1 },
  removed: { flex: 1, paddingHorizontal: inset.screen, paddingTop: 80, gap: space.lg, backgroundColor: color.surface },
});
