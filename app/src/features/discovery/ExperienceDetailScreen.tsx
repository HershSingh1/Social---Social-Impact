// Figma: 4322:7841 4.4 Event detail · parity (base 4169:333), 4196:4495 saved, 4197:3475 directions, 4196:4602 add to calendar
// (not built: C1). Older note: 4169:333 4.4 Event detail, 4196:4495 saved, 4197:3475 directions, 4196:4602 add to calendar (not built: C1)
// (file 2kbelG2zUMSgjLrSy0YLUF). Plan this opens 4223:6063 Send to group (PlanThisSheet). Reviews: 4171:1747, 4229:7065.
// Share (4225:7202) opens the system share sheet with a link to this listing.
import { useQuery } from '@tanstack/react-query';
import * as Linking from 'expo-linking';
import { router, type Href, useLocalSearchParams } from 'expo-router';
import { useContext, useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaInsetsContext, SafeAreaView } from 'react-native-safe-area-context';
import { Button, Card, ErrorState, Label, Loading, Tag } from '@/ui';
import { color, inset, minTap, opacity, radius, screenGradient, shadow, size, space, type } from '@/ui/theme';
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
import { Icon, type IconName } from '@/ui/Icon';

const HERO_HEIGHT = 210; // photo under the status bar in 4169:333 (4169:336)
const HERO_BUTTON_TOP = 12; // back, share and bookmark sit 12 pt into the photo
const HERO_BUTTON_GAP = 8; // between share and bookmark
const HERO_ICON = 20; // glyph in the 40 pt round buttons (4322:7841)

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


// Info row (4169:351): 36 pt icon tile, title and a caption line. With `action` the whole row is the control, as the
// Directions line in 4169:357 is.
function InfoRow({ icon, title, detail, action }: { icon: IconName; title: string; detail: string; action?: { label: string; onPress: () => void } }) {
  const content = <>
    <View style={styles.iconTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name={icon} size={size.menuIcon} color={color.text} />
    </View>
    <View style={styles.infoText}><Label style={type.subhead}>{title}</Label><Label style={styles.infoDetail}>{detail}</Label></View>
  </>;
  return action
    ? <Pressable accessibilityRole="button" accessibilityLabel={action.label} onPress={action.onPress}
      style={({ pressed }) => [styles.infoRow, pressed && styles.pressed]}>{content}</Pressable>
    : <View style={styles.infoRow}>{content}</View>;
}

// The Premium tag in the tag row (4322:7841 Tag/Premium): sparkles and the word on an orange-soft pill.
function PremiumTag() {
  return <View style={styles.premium} accessible accessibilityLabel="Premium">
    <Icon name="sparkles" size={12} color={color.orangeInk} />
    <Label style={styles.premiumText}>Premium</Label>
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

// The 40 pt round buttons on the photo (4225:7188, 4225:7202, 4225:7195). Each hit area grows to 44 pt around the circle.
const HIT_TOP = HERO_BUTTON_TOP - (minTap - size.mapButton) / 2;

function BackButton({ top = 56 }: { top?: number }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={goBack} style={[styles.backHit, { top }]}>
    <View style={styles.circle}><Icon name="chevron-left" size={HERO_ICON} color={color.text} /></View>
  </Pressable>;
}

function ShareButton({ name, id }: { name: string; id: string }) {
  async function share() {
    await Share.share({ message: `${name} on Sidequest: ${Linking.createURL(`/experience/${id}`)}` });
  }
  return <Pressable accessibilityRole="button" accessibilityLabel={`Share ${name}`} onPress={() => { void share(); }}
    style={[styles.rightHit, { top: HIT_TOP, right: space.lg + size.mapButton + HERO_BUTTON_GAP }]}>
    <View style={styles.circle}><Icon name="share" size={HERO_ICON} color={color.text} /></View>
  </Pressable>;
}

// Bookmark on the photo (4169:333); filled once saved (4196:4495).
function SaveButton({ saved, onPress }: { saved: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Saved. Change where this is saved' : 'Save this activity'}
    onPress={onPress} style={[styles.rightHit, { top: HIT_TOP, right: space.lg }]}>
    <View style={[styles.circle, saved && styles.savedCircle]}>
      <Icon name="bookmark" size={HERO_ICON} color={saved ? color.onPrimary : color.text} />
    </View>
  </Pressable>;
}

export function ExperienceDetail({ experience, userId }: { experience: Experience; userId?: string }) {
  const [imageFailed, setImageFailed] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  // Read from context so the screen still renders where no provider is mounted (unit tests); the top is then 0.
  const topInset = useContext(SafeAreaInsetsContext)?.top ?? 0;
  const saves = useSaves(userId);
  const saved = !!userId && !!saves.data && isSavedAnywhere(saves.data, userId, experience.id);
  useEffect(() => {
    if (experience.status === 'published') logEvent('experience_viewed', { experience_id: experience.id });
  }, [experience.id, experience.status]);
  const price = priceTexts(experience);
  const timing = formatTiming(experience);
  const url = sourceUrl(experience.source);
  const location = formatLocation(experience);
  const meetingPoint = experience.meeting_point?.trim();
  const directions = directionsUrl(experience);

  if (experience.status !== 'published') return <View style={styles.removed}>
    <BackButton /><Label accessibilityRole="header" style={type.title1}>This listing was removed</Label>
    <Label>Existing plans still keep the activity details that were originally sent.</Label>
  </View>;

  // The status bar keeps the screen's pink fade and the photo starts under it, as in 4169:333.
  return <View style={[styles.flex, { paddingTop: topInset }]}>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        {experience.image_url && !imageFailed
          ? <Image source={{ uri: experience.image_url }} resizeMode="cover" style={styles.heroImage}
            accessibilityLabel={`${experience.name} photo`} onError={() => setImageFailed(true)} />
          : <View style={styles.heroPlaceholder} accessible accessibilityRole="image"
            accessibilityLabel={`${experience.category} placeholder image`}>
            <Label style={type.title1}>{experience.category}</Label>
          </View>}
        <BackButton top={HIT_TOP} />
        <ShareButton name={experience.name} id={experience.id} />
        {userId && <SaveButton saved={saved} onPress={() => setSaveOpen(true)} />}
      </View>

      <View style={styles.body}>
        <View style={styles.tags}>
          <Tag label={experience.category} variant="soft" />
          <Tag label={price.tag} variant={price.tag === 'Price unknown' ? 'outline' : 'accent'} />
          {experience.origin === 'local_spot' && <PremiumTag />}
        </View>
        <LocalSpotTags item={experience} />
        <Label accessibilityRole="header" style={type.title1}>{experience.name}</Label>
        <View>
          <InfoRow icon="calendar" title={timing.label} detail={timing.detail} />
          {timing.sessions.length > 0 && <View style={styles.tags}>{timing.sessions.map(session => <Tag key={session} label={session} />)}</View>}
          <InfoRow icon="map-pin" title={location}
            detail={directions ? joinMeta([meetingPoint && `Meet at ${meetingPoint}`, 'Directions']) : 'Directions open once the address is checked.'}
            action={directions ? { label: `Directions to ${location}`, onPress: () => { void Linking.openURL(directions); } } : undefined} />
          <InfoRow icon="dollar-sign" title={price.row} detail={`Duration: ${formatDuration(experience.duration_min) ?? 'varies'}`} />
          {experience.host_id && <HostRow hostId={experience.host_id} />}
        </View>
        {/* About comes before the interest row and reviews, as in 4169:333. */}
        <View style={styles.about}>
          <Label accessibilityRole="header" style={type.headline}>About</Label>
          <Label style={styles.aboutText}>{experience.description.trim() || 'Description being checked.'}</Label>
        </View>
        {userId && <InterestRoster experienceId={experience.id} userId={userId} />}
        {userId && <WantToDo experienceId={experience.id} experienceName={experience.name} userId={userId} />}

        {userId && <PublicReviews experienceId={experience.id} />}
        <BookingNotice required={experience.booking_required} providerName={experience.provider_name}
          url={experience.booking_url || url} />
        {userId && experience.origin === 'local_spot' && experience.added_by === userId && <LocalSpotOwner experienceId={experience.id} />}
        {/* Source card (4322:7841): 4 pt between lines, then two small secondary buttons side by side. */}
        <Card style={styles.source}>
          <Label style={type.headline}>Source</Label>
          <Label style={type.callout}>{experience.provider_name || 'Source listing'}</Label>
          <Label style={type.caption}>{formatCheckedOn(experience.checked_on)}</Label>
          {(url || userId) && <View style={styles.sourceActions}>
            {url && <Button label="View source" variant="secondary" size="small"
              onPress={async () => { await Linking.openURL(url); }} />}
            {userId && <Button label="Report outdated info" variant="secondary" size="small" onPress={() => setReportOpen(true)} />}
          </View>}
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
  // The top edge is left to each view: the photo runs under the status bar and the removed state pads itself.
  return <SafeAreaView style={styles.screen} edges={['bottom']}>
    {!id ? <ErrorState message="This activity link is incomplete." onRetry={goBack} />
      : query.isLoading ? <Loading label="Loading activity…" />
        : query.error ? <ErrorState message="Couldn’t load this activity." onRetry={async () => { await query.refetch(); }} />
          : query.data ? <ExperienceDetail experience={query.data} userId={session?.user.id} />
            : <View style={styles.removed}><BackButton /><Label accessibilityRole="header" style={type.title1}>This listing was removed</Label></View>}
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  flex: { flex: 1 }, screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  content: { paddingBottom: space.xl }, hero: { height: HERO_HEIGHT, backgroundColor: color.muted },
  heroImage: { width: '100%', height: '100%' },
  heroPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: inset.screen, backgroundColor: color.orangeSoft },
  backHit: { position: 'absolute', left: space.lg, minWidth: minTap, minHeight: minTap, justifyContent: 'center' },
  rightHit: { position: 'absolute', minWidth: minTap, minHeight: minTap, alignItems: 'flex-end', justifyContent: 'center' },
  circle: { width: size.mapButton, height: size.mapButton, borderRadius: size.mapButton / 2, backgroundColor: color.bg,
    alignItems: 'center', justifyContent: 'center', boxShadow: [...shadow.card] },
  // 4169:344: 12 pt below the photo, 16 pt between blocks.
  body: { paddingHorizontal: inset.screen, paddingTop: space.md, gap: space.lg },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  // Rows stack with no gap; 6 pt above and below a 36 pt tile makes each 48 pt (4169:350).
  infoRow: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: 6 },
  infoDetail: { ...type.caption, color: color.textSecondary },
  pressed: { opacity: opacity.pressed },
  iconTile: { width: 36, height: 36, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  savedCircle: { backgroundColor: color.primary }, infoText: { flex: 1, gap: space.xxs },
  about: { gap: space.xs }, aboutText: { ...type.callout, color: color.textSecondary },
  source: { gap: space.xs },
  sourceActions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, paddingTop: space.xs },
  premium: { flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.sm, paddingVertical: space.xs,
    borderRadius: radius.pill, borderWidth: 1, borderColor: color.orange, backgroundColor: color.orangeSoft },
  premiumText: { ...type.captionStrong, color: color.orangeInk },
  footer: { flexDirection: 'row', gap: 10, paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, borderTopWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  action: { flex: 1 },
  removed: { flex: 1, paddingHorizontal: inset.screen, paddingTop: 120, gap: space.lg, backgroundColor: color.surface },
});
