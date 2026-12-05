// Figma: 4322:7619 2.2 New group (parity), photo 4192:2269, contacts pre-prompt 4192:2481, contacts denied 4192:2622
// (file 2kbelG2zUMSgjLrSy0YLUF). A full screen, not a sheet. The code is not drawn here: it only exists once the
// server issues it on create. 2.2b Group created (4322:7669) is skipped; the new group opens on the hub's Lobby tab
// (2.3), and only after the server's invite code has been read back.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Avatar, Button, Card, Label, Sheet, TextField } from '../../ui';
import { Icon } from '@/ui/Icon';
import { color, opacity, radius, shadow, space, type } from '../../ui/theme';
import { PhotoPermissionDenied, pickProfilePhoto } from '../auth/photo';
import { inviteCandidates, inviteToGroup } from '../invites/candidates';
import { canSendText, pickContact, sendText, type Person as Contact } from '../invites/contacts';
import { inviteMessage } from '../invites/message';
import { ActionMenu } from './ActionMenu';
import { createGroup, GroupError, rosterKey, validateGroupName, type CreatedGroup } from './api';
import { fetchGroupExtras, groupExtrasKey } from './overview';
import { GroupFrame, NavIcon } from './GroupFrame';

type Props = { userId: string; onClose: () => void; onViewGroup: (groupId: string) => void };

const failureMessage = (error: unknown) =>
  error instanceof GroupError && error.code === 'group_limit_reached'
    ? 'You are in 20 groups already. Leave one to create another.'
    : 'Couldn’t create the group. Check your connection and try again.';

function Checkbox({ checked }: { checked: boolean }) {
  return <View style={[styles.checkbox, checked && styles.checkboxOn]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {checked && <Icon name="check" size={16} color={color.onPrimary} />}
  </View>;
}

function PersonRow({ name, uri, caption, checked, onPress }: {
  name: string; uri?: string; caption: string; checked: boolean; onPress: () => void;
}) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={`${name}, ${caption}`} accessibilityState={{ checked }} onPress={onPress}
    style={({ pressed }) => [styles.person, pressed && styles.pressed]}>
    <Avatar name={name} uri={uri} />
    <View style={styles.text}>
      <Label style={type.bodyStrong} numberOfLines={1}>{name}</Label>
      <Label style={styles.caption}>{caption}</Label>
    </View>
    <Checkbox checked={checked} />
  </Pressable>;
}

export function NewGroupScreen({ userId, onClose, onViewGroup }: Props) {
  const [name, setName] = useState('');
  const [fieldError, setFieldError] = useState<string>();
  const [search, setSearch] = useState('');
  const [chosen, setChosen] = useState<string[]>([]);
  const [texted, setTexted] = useState<Contact[]>([]);
  const [photo, setPhoto] = useState<string>();
  const [photoMenu, setPhotoMenu] = useState(false);
  const [photoNote, setPhotoNote] = useState<string>();
  const [prompt, setPrompt] = useState(false);
  const [contactsOff, setContactsOff] = useState(false);
  const [contactNote, setContactNote] = useState<string>();
  // One key per attempt at the same name: a retry after a dropped connection returns the same group instead of making
  // a second one (rule 3, G13). A different name is a different request. Invites keep one key per person.
  const attempt = useRef<{ name: string; key: string }>(undefined);
  const inviteKeys = useRef(new Map<string, string>());

  const queryClient = useQueryClient();
  const people = useQuery({ queryKey: ['invite-candidates', userId, 'new'], queryFn: () => inviteCandidates(userId) });
  const shown = (people.data ?? []).filter(p => p.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const invited = chosen.length + texted.length;
  const toggle = (id: string) => setChosen(current => current.includes(id) ? current.filter(x => x !== id) : [...current, id]);

  async function create() {
    const clean = name.trim();
    const invalid = validateGroupName(name);
    setFieldError(invalid ?? undefined);
    if (invalid) return;
    if (attempt.current?.name !== clean) attempt.current = { name: clean, key: randomUUID() };
    let group: CreatedGroup;
    try {
      group = await createGroup(attempt.current.key, clean);
    } catch (error) {
      // The name stays in the field. A name problem shows under the field; anything else under the button.
      if (error instanceof GroupError && error.code === 'invalid_group_name') setFieldError(validateGroupName(name) ?? 'Enter a group name of 1 to 50 characters.');
      else throw error;
      return;
    }
    // The group exists now, so a failed invite never blocks it; the lobby's Not joined yet card and Invite rows cover it.
    await Promise.allSettled(chosen.map(id => {
      const key = inviteKeys.current.get(id) ?? randomUUID();
      inviteKeys.current.set(id, key);
      return inviteToGroup(group.groupId, id, key);
    }));
    await waitForCode(group.groupId);
    // People picked from the phone's contacts get the code by text. This used to be a button on 2.2b; now Messages opens
    // before the lobby. Cancelling it, or no Messages, just moves on: the lobby has the same Invite from contacts action.
    if (texted.length > 0 && await canSendText()) await sendText(texted.map(p => p.number), inviteMessage(clean, group.code));
    onViewGroup(group.groupId);
  }

  // The lobby reads the code from the server like everyone else, so don't open it until a read returns one. If it never
  // does, the error shows under the button and Try again reuses the same client key, which returns the same group.
  async function waitForCode(groupId: string) {
    for (let tries = 0; tries < 5; tries++) {
      const extras = await queryClient.fetchQuery({ queryKey: groupExtrasKey(groupId), queryFn: () => fetchGroupExtras(groupId), staleTime: 0 });
      if (extras.code) { void queryClient.invalidateQueries({ queryKey: rosterKey(groupId) }); return; }
      await new Promise(resolve => setTimeout(resolve, 400));
    }
    throw new Error('code_not_ready');
  }

  async function choosePhoto() {
    setPhotoMenu(false);
    setPhotoNote(undefined);
    try {
      const picked = await pickProfilePhoto();
      if (picked) setPhoto(picked.uri);
    } catch (error) {
      setPhotoNote(error instanceof PhotoPermissionDenied ? 'Photos are off for Sidequest. Turn them on in iPhone Settings to add one.' : 'Couldn’t use that photo. Try another.');
    }
  }

  // Asked when the person taps Continue on the pre-prompt: the iPhone's own contact picker, one person at a time.
  async function addFromContacts() {
    setPrompt(false);
    setContactNote(undefined);
    const picked = await pickContact();
    if (picked.kind === 'denied') { setContactsOff(true); return; }
    if (picked.kind === 'no-number') { setContactNote(`${picked.name} has no phone number, so Sidequest can’t text them.`); return; }
    if (picked.kind === 'person') {
      setContactsOff(false);
      setTexted(current => current.some(p => p.key === picked.person.key) ? current : [...current, picked.person]);
    }
  }

  return <GroupFrame title="New group" left={<NavIcon icon="x" label="Close" onPress={onClose} />}
    footer={<Button label={invited > 0 ? `Create group · ${invited} invited` : 'Create group'} onPress={create} errorMessage={failureMessage} />}>
    <View style={styles.top}>
      <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Change group photo' : 'Add a group photo'}
        onPress={() => setPhotoMenu(true)} style={({ pressed }) => [styles.photo, pressed && styles.pressed]}>
        {photo ? <Image source={{ uri: photo }} style={styles.photoFill} accessibilityIgnoresInvertColors />
          : <Icon name="camera" size={36} color={color.orangeInk} />}
      </Pressable>
      <View style={styles.flex}>
        <TextField label="Group name" value={name} onChangeText={setName} error={fieldError}
          autoCapitalize="words" returnKeyType="done" placeholder="Friday Crew" />
      </View>
    </View>
    {photoNote && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.caption}>{photoNote}</Label>}

    <Card style={styles.contacts}>
      <Label accessibilityRole="header" style={type.overline}>Add from contacts</Label>
      <View style={styles.search}>
        <Icon name="search" size={18} color={color.textTertiary} />
        <TextInput value={search} onChangeText={setSearch} accessibilityLabel="Search name or phone number"
          placeholder="Search name or phone number" placeholderTextColor={color.textTertiary} autoCorrect={false} style={styles.searchInput} />
      </View>
      {people.isPending && <Label style={styles.caption}>Looking for people you know…</Label>}
      {people.isError && <Button label="Try again" variant="text" size="compact" onPress={async () => { await people.refetch(); }}
        accessibilityLabel="Couldn’t load people. Try again" />}
      {people.data && shown.length === 0 && texted.length === 0
        && <Label style={styles.caption}>{search ? 'No one matches that search.' : 'No one to add yet. Share the code after you create the group.'}</Label>}
      {shown.map(person => <PersonRow key={person.id} name={person.name} uri={person.uri} caption="On Figo"
        checked={chosen.includes(person.id)} onPress={() => toggle(person.id)} />)}
      {texted.map(person => <PersonRow key={person.key} name={person.name} caption="Gets a text with the code" checked
        onPress={() => setTexted(current => current.filter(p => p.key !== person.key))} />)}
      {contactNote && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.caption}>{contactNote}</Label>}
      <Button label="Add from your phone’s contacts" variant="secondary" size="small" onPress={async () => setPrompt(true)} />
    </Card>

    {contactsOff && <Card style={styles.denied}>
      <View style={styles.deniedTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name="lock" size={18} color={color.orangeInk} />
      </View>
      <View style={styles.text}>
        <Label style={type.subhead}>Contacts are off</Label>
        <Label style={styles.caption}>You can still invite with the code.</Label>
      </View>
      <Button label="Open Settings" variant="secondary" size="small" onPress={async () => { await Linking.openSettings(); }} />
    </Card>}

    <ActionMenu title="Group photo" visible={photoMenu} onClose={() => setPhotoMenu(false)} actions={[
      // "Take photo" (4192:2269) waits for the camera permission string, which lives in app.config.js.
      { key: 'library', icon: 'upload', label: 'Choose from library', onPress: () => { void choosePhoto(); } },
      ...(photo ? [{ key: 'remove', icon: 'x' as const, label: 'Remove photo', onPress: () => { setPhoto(undefined); setPhotoMenu(false); } }] : []),
    ]} />

    <Sheet title="Find friends on Figo?" visible={prompt} onClose={() => setPrompt(false)} showClose={false}>
      <View style={styles.promptTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name="users" size={24} color={color.orangeInk} />
      </View>
      <Label style={styles.promptBody}>Pick people from your contacts to text them the group code. Contacts stay on your phone. Next, iOS shows its contact picker.</Label>
      <View>
        <Button label="Continue" onPress={addFromContacts} errorMessage="Couldn’t open your contacts. Try again." />
        <Button label="Not now" variant="text" onPress={async () => setPrompt(false)} />
      </View>
    </Sheet>
  </GroupFrame>;
}

const styles = StyleSheet.create({
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: space.lg },
  flex: { flex: 1 },
  // Photo tile: 72 pt, 18 pt corners, camera 36 (4322:7619). Its top is level with the label's top and its bottom with the 48 pt field (the 72 pt Input frame).
  photo: { width: 72, height: 72, borderRadius: 18, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill,
    alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  photoFill: { width: '100%', height: '100%' },
  pressed: { opacity: opacity.pressed },
  contacts: { paddingTop: 16, paddingBottom: 6, gap: space.sm },
  search: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 44, paddingHorizontal: space.md, backgroundColor: color.bg,
    borderWidth: 1, borderColor: color.searchBorder, borderRadius: radius.sm, boxShadow: [...shadow.field] },
  searchInput: { ...type.input, flex: 1, color: color.text, paddingVertical: space.sm },
  person: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 56, paddingVertical: space.sm },
  text: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: color.lineStrong, backgroundColor: color.bg,
    alignItems: 'center', justifyContent: 'center' },
  checkboxOn: { backgroundColor: color.primary, borderColor: color.primary },
  denied: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  deniedTile: { width: 36, height: 36, borderRadius: 9, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill,
    alignItems: 'center', justifyContent: 'center' },
  promptTile: { width: 48, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: color.tileBorder, backgroundColor: color.tileFill,
    alignItems: 'center', justifyContent: 'center' },
  promptBody: { ...type.callout, color: color.textSecondary },
});
