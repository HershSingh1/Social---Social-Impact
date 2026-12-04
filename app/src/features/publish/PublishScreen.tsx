// Figma: 4223:6111 Post an Event (compose), 4197:4026 preview, 4171:941 submitted, 4197:4130 location,
// 4197:4333 date and time, 4197:4431 cover photo (file 2kbelG2zUMSgjLrSy0YLUF). Personal posting only (D24): there is no
// "Posting as" choice, no Verify organization step and no open event group. Compose, Preview and Publish share one draft.
import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useAuth } from '../auth';
import { Button, Chip, ErrorState, Label, Loading, Sheet, TextField } from '../../ui';
import { color, screenGradient, inset, minTap, radius, shadow, size, space, type } from '../../ui/theme';
import { supabase } from '../../lib/supabase';
import { formatDate, formatTime } from '../../lib/format';
import { chooseListingPhoto, PhotoPermissionDenied } from '../discovery/listingPhoto';
import { CATEGORIES, loadSubmissions, type Submission } from '../discovery/suggestions';
import { DateTimeSheet } from './DateTimeSheet';
import { EventPreview } from './EventPreview';
import { PlaceSheet, type Place } from './PlaceSheet';
import { SubmittedView } from './SubmittedView';
import { EMPTY_EVENT, EventSubmitError, draftFromEvent, eventPayload, newEventKey, startInstant, submissionsKey, submitEvent, validateEvent,
  type EventDraft, type EventErrors } from './eventDraft';

type Step = 'compose' | 'preview' | 'submitted';
const TITLES: Record<Step, string> = { compose: 'Post an event', preview: 'Preview', submitted: 'Post an event' };
const PHOTO_OFF = 'Photos are off for Sidequest. Turn them on in iPhone Settings. You can still post without a cover photo.';

/** Loads the poster's own name for "Hosted by". It reads only the signed-in person's own profile row. */
function useMyName(userId: string) {
  return useQuery({ queryKey: ['my-display-name', userId], staleTime: 10 * 60_000, queryFn: async () => {
    const { data, error } = await supabase.from('profiles').select('display_name').eq('id', userId).maybeSingle();
    if (error) throw error;
    return (data as { display_name: string } | null)?.display_name?.trim() || null;
  } }).data ?? null;
}

function PickerField({ label, value, placeholder, error, onPress }: { label: string; value: string; placeholder: string; error?: string; onPress: () => void }) {
  return <View style={styles.fieldWrap}>
    <Label style={styles.fieldLabel}>{label}</Label>
    <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${value || 'not set'}`} accessibilityHint={error ? `Error: ${error}` : undefined}
      onPress={onPress} style={styles.pickerField}>
      <Label style={value ? undefined : styles.placeholder}>{value || placeholder}</Label>
    </Pressable>
    {error && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{error}</Label>}
  </View>;
}

function NavBar({ title, onClose, right }: { title: string; onClose: () => void; right?: { label: string; onPress: () => void } }) {
  return <View style={styles.nav}>
    <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.navSide}>
      <Feather name="x" size={size.tabIcon + 2} color={color.text} />
    </Pressable>
    <Label accessibilityRole="header" style={[type.headline, styles.navTitle]}>{title}</Label>
    <View style={[styles.navSide, styles.navRight]}>
      {right && <Button label={right.label} variant="text" size="small" onPress={right.onPress} />}
    </View>
  </View>;
}

export default function PublishScreen() {
  const { session } = useAuth();
  // Signing out re-renders this screen once with no session before the auth gate moves off it.
  if (!session) return null;
  return <PublishForm userId={session.user.id} />;
}

function PublishForm({ userId }: { userId: string }) {
  const client = useQueryClient();
  const { resubmit } = useLocalSearchParams<{ resubmit?: string }>();
  const resubmitId = Array.isArray(resubmit) ? resubmit[0] : resubmit;
  const hostName = useMyName(userId);
  const mine = useQuery({ queryKey: submissionsKey(userId), queryFn: () => loadSubmissions(userId) });

  const [step, setStep] = useState<Step>('compose');
  const [draft, setDraft] = useState<EventDraft>(EMPTY_EVENT);
  const [errors, setErrors] = useState<EventErrors>({});
  const [resubmitting, setResubmitting] = useState<string>();
  const [sent, setSent] = useState<{ draft: EventDraft; id: string }>();
  const [sheet, setSheet] = useState<'place' | 'time' | 'cover'>();
  const [photoNote, setPhotoNote] = useState<string>();
  const [seeded, setSeeded] = useState<string>();
  const attempt = useRef<{ body: string; key: string }>(undefined);

  // Coming back to a submission that needs changes: the draft starts from what was sent.
  const editable = resubmitId ? mine.data?.find(s => s.id === resubmitId && s.kind === 'event' && s.state === 'needs_changes') : undefined;
  if (editable && seeded !== editable.id) { setSeeded(editable.id); setDraft(draftFromEvent(editable)); setResubmitting(editable.id); }

  const set = (field: keyof EventDraft) => (value: string) => { setDraft(d => ({ ...d, [field]: value })); setErrors(e => ({ ...e, [field]: undefined })); };
  const start = startInstant(draft);

  async function send() {
    const found = validateEvent(draft); setErrors(found);
    if (Object.keys(found).length) { setStep('compose'); return; }
    // A retry of the same draft keeps its key; an edited draft is a new request.
    const body = JSON.stringify(eventPayload(draft, resubmitting));
    if (attempt.current?.body !== body) attempt.current = { body, key: newEventKey() };
    let id: string;
    try { id = await submitEvent(draft, attempt.current.key, resubmitting); }
    catch (error) { if (error instanceof EventSubmitError) { setErrors(error.fields); setStep('compose'); return; } throw error; }
    attempt.current = undefined;
    setSent({ draft, id }); setResubmitting(undefined); setStep('submitted');
    await client.invalidateQueries({ queryKey: submissionsKey(userId) });
  }

  async function pickPhoto() {
    setSheet(undefined); setPhotoNote(undefined);
    try {
      const url = await chooseListingPhoto(userId);
      if (url) { setDraft(d => ({ ...d, imageUrl: url, photoConfirmed: false })); setErrors(e => ({ ...e, imageUrl: undefined, photoConfirmed: undefined })); }
    } catch (error) {
      setPhotoNote(error instanceof PhotoPermissionDenied ? PHOTO_OFF : 'Couldn’t add that photo. Try another.');
    }
  }

  function edit(submission: Submission) { setDraft(draftFromEvent(submission)); setResubmitting(submission.id); setErrors({}); setStep('compose'); }
  function place({ location, lat, lng }: Place) { setDraft(d => ({ ...d, location, lat, lng })); setErrors(e => ({ ...e, location: undefined })); setSheet(undefined); }

  if (resubmitId && !editable) return <SafeAreaView style={styles.screen}>
    <NavBar title="Post an event" onClose={() => router.back()} />
    <View style={styles.body}>
      {mine.isPending ? <Loading label="Loading your event…" />
        : mine.isError ? <ErrorState message="Couldn’t load your event." onRetry={async () => { await mine.refetch(); }} />
          : <ErrorState title="Nothing to edit" message="This event isn’t waiting for changes." icon="calendar" retryLabel="Go back" onRetry={() => router.back()} />}
    </View>
  </SafeAreaView>;

  const count = Object.keys(errors).length;
  const published = step === 'submitted';
  const label = resubmitting ? 'Resend for review' : 'Publish event';
  return <SafeAreaView style={styles.screen}>
    <NavBar title={TITLES[step]} onClose={() => router.back()}
      right={step === 'compose' ? { label: 'Preview', onPress: async () => { setStep('preview'); } } : undefined} />
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {step === 'preview' && <EventPreview draft={draft} hostName={hostName} onBack={() => setStep('compose')} />}
      {published && sent && <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <SubmittedView draft={sent.draft} submission={mine.data?.find(s => s.id === sent.id)} onEdit={edit} />
      </ScrollView>}
      {step === 'compose' && <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        {count > 0 && <Label accessibilityRole="alert" style={styles.notice}>{count} {count === 1 ? 'thing' : 'things'} to fix before you post. Everything you typed is still here.</Label>}
        <View style={styles.fieldWrap}>
          {draft.imageUrl
            ? <>
              <Image source={{ uri: draft.imageUrl }} style={styles.cover} accessibilityLabel="Your cover photo" />
              <View style={styles.row}>
                <Button label="Change photo" variant="secondary" size="small" onPress={async () => setSheet('cover')} />
                <Button label="Remove photo" variant="text" size="small" onPress={async () => { setDraft(d => ({ ...d, imageUrl: '', photoConfirmed: false })); }} />
              </View>
              <Chip label="I may share this photo. I took it or have permission to use it." selected={draft.photoConfirmed}
                onPress={() => { setDraft(d => ({ ...d, photoConfirmed: !d.photoConfirmed })); setErrors(e => ({ ...e, photoConfirmed: undefined })); }} />
            </>
            : <Pressable accessibilityRole="button" accessibilityLabel="Add a cover photo" onPress={() => setSheet('cover')} style={styles.coverEmpty}>
              <Feather name="upload" size={size.tabIcon} color={color.text} />
              <Label style={styles.coverText}>Add a cover photo</Label>
            </Pressable>}
          {errors.photoConfirmed && <Label accessibilityRole="alert">{errors.photoConfirmed}</Label>}
          {errors.imageUrl && <Label accessibilityRole="alert">{errors.imageUrl}</Label>}
          {photoNote && <>
            <Label accessibilityRole="alert" style={styles.notice}>{photoNote}</Label>
            <Button label="Open iPhone Settings" variant="text" size="small" onPress={async () => { await Linking.openSettings(); }} />
          </>}
        </View>
        <TextField label="Event name" value={draft.name} onChangeText={set('name')} error={errors.name} />
        <TextField label="Description" value={draft.description} onChangeText={set('description')} error={errors.description} multiline
          placeholder="What is it, who is it for, what should people bring?" style={styles.multiline} />
        <View style={styles.fieldWrap}>
          <Label style={styles.fieldLabel}>Category</Label>
          <View style={styles.row}>{CATEGORIES.map(category =>
            <Chip key={category} label={category} selected={draft.category === category} onPress={() => set('category')(category)} />)}</View>
          {errors.category && <Label accessibilityRole="alert">{errors.category}</Label>}
        </View>
        <View style={styles.row}>
          <View style={styles.half}><PickerField label="Date" value={start ? formatDate(start) : ''} placeholder="Choose a date" onPress={() => setSheet('time')} error={errors.startLocal} /></View>
          <View style={styles.half}><PickerField label="Time" value={start ? formatTime(start, { style: 'full' }) : ''} placeholder="Choose a time" onPress={() => setSheet('time')} /></View>
        </View>
        <PickerField label="Location" value={draft.location} placeholder="Search for a place" onPress={() => setSheet('place')} error={errors.location} />
        <TextField label="Price" value={draft.price} onChangeText={set('price')} error={errors.price} placeholder="Free or an amount, like 12.50" />
      </ScrollView>}
      {step !== 'submitted'
        ? <View style={styles.footer}><Button label={label} onPress={send} errorMessage="Couldn’t send this. Everything you typed is still here. Try again." /></View>
        : <View style={styles.footer}><Button label="Done" onPress={async () => { router.back(); }} /></View>}
    </KeyboardAvoidingView>
    <DateTimeSheet visible={sheet === 'time'} startLocal={draft.startLocal} onClose={() => setSheet(undefined)}
      onDone={startLocal => { setDraft(d => ({ ...d, startLocal })); setErrors(e => ({ ...e, startLocal: undefined })); setSheet(undefined); }} />
    <PlaceSheet visible={sheet === 'place'} onPick={place} onClose={() => setSheet(undefined)} />
    <Sheet title="Add a cover photo" visible={sheet === 'cover'} onClose={() => setSheet(undefined)}>
      <Button label="Choose from library" variant="secondary" onPress={pickPhoto} />
    </Sheet>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient }, flex: { flex: 1 },
  nav: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: space.sm },
  navSide: { minWidth: 84, minHeight: minTap, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: space.md },
  navRight: { alignItems: 'flex-end', paddingLeft: 0 },
  navTitle: { flex: 1, textAlign: 'center' },
  body: { paddingHorizontal: inset.screen, paddingTop: space.sm, paddingBottom: space.xl, gap: space.md },
  footer: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg, borderTopWidth: 1, borderTopColor: color.line },
  notice: { ...type.callout, backgroundColor: color.orangeSoft, color: color.orangeInk, padding: space.md },
  fieldWrap: { gap: inset.fieldGap }, fieldLabel: { ...type.subhead, color: color.textSecondary },
  pickerField: { minHeight: size.field, justifyContent: 'center', paddingHorizontal: inset.field, paddingVertical: space.sm, backgroundColor: color.bg,
    borderWidth: 1, borderColor: color.lineStrong, borderRadius: radius.sm },
  placeholder: { color: color.textMuted },
  multiline: { minHeight: 120, textAlignVertical: 'top', paddingTop: space.md },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }, half: { flexGrow: 1, flexBasis: 140 },
  coverEmpty: { minHeight: 110, alignItems: 'center', justifyContent: 'center', gap: space.sm, backgroundColor: color.bg, borderRadius: radius.lg,
    borderWidth: 1, borderStyle: 'dashed', borderColor: color.lineStrong, boxShadow: [...shadow.card] },
  coverText: { ...type.subhead, color: color.textSecondary },
  cover: { width: '100%', height: 160, borderRadius: radius.lg, backgroundColor: color.muted },
});
