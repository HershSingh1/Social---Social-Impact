// Figma: Settings 4170:1141 and Confirm · Delete account 4170:1299 (file 2kbelG2zUMSgjLrSy0YLUF). Location sharing is in the frame
// but its screen is not built yet (D3), so it is left out. Profile photo, budget, quiz and preferences keep their rows.
import Feather from '@expo/vector-icons/Feather';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { avatarUrl } from '../../lib/avatar';
import { Avatar, Button, Card, ErrorState, Label, Loading, Overline, Screen, Sheet } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { deleteAccountAndClear, signOutAndClear } from '../profile/privateState';
import { loadOwnProfile, ownProfileKey, saveAvatarPath, type OwnProfile } from './api';
import { useOptionalAuth } from './authContext';
import { ProfilePhotoControl } from './ProfilePhotoControl';
import { deleteProfilePhoto, uploadProfilePhoto, type ImageResult } from './photo';

type LinkRow = { icon: keyof typeof Feather.glyphMap; label: string; href: string };
const PREFERENCES: LinkRow[] = [
  { icon: 'bell', label: 'Notifications', href: '/notification-settings' },
  { icon: 'calendar', label: 'Calendar', href: '/calendar-settings' },
  { icon: 'sliders', label: 'Preferences', href: '/preferences' },
  { icon: 'dollar-sign', label: 'Budget and getting around', href: '/profile-defaults' },
  { icon: 'help-circle', label: 'Activity quiz', href: '/quiz' },
  { icon: 'list', label: 'Bucket list', href: '/bucket' },
];

export function SettingsScreen() {
  const [confirming, setConfirming] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const client = useQueryClient();
  const email = useOptionalAuth()?.session?.user.email;
  const profile = useQuery({ queryKey: ownProfileKey, queryFn: loadOwnProfile });

  async function replacePhoto(current: OwnProfile, photo: ImageResult) {
    const nextPath = await uploadProfilePhoto(current.userId, photo.uri);
    try { await saveAvatarPath(current, nextPath); }
    catch (error) { await deleteProfilePhoto(nextPath).catch(() => {}); throw error; }
    client.setQueryData<OwnProfile>(ownProfileKey, { ...current, avatarPath: nextPath });
    await deleteProfilePhoto(current.avatarPath).catch(() => {});
  }

  async function removePhoto(current: OwnProfile) {
    await saveAvatarPath(current, null);
    try { await deleteProfilePhoto(current.avatarPath); }
    catch (error) {
      await saveAvatarPath(current, current.avatarPath).catch(() => {});
      throw error;
    }
    client.setQueryData<OwnProfile>(ownProfileKey, { ...current, avatarPath: null });
  }

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);
    setSignOutError(false);
    try { await signOutAndClear(client); }
    catch { setSignOutError(true); }
    finally { setSigningOut(false); }
  }

  return <Screen tinted>
    <View style={styles.bar}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
        <Feather name="chevron-left" size={size.tabIcon + 2} color={color.text} />
      </Pressable>
      <Label accessibilityRole="header" style={type.headline}>Settings</Label>
      <View style={styles.back} />
    </View>

    <Card>
      <View style={styles.account}>
        {profile.data && <Avatar name={profile.data.name} uri={avatarUrl(profile.data.avatarPath)} size="md" />}
        <View style={styles.accountText}>
          <Label style={type.bodyStrong}>{profile.data?.name ?? 'Your account'}</Label>
          <Label style={styles.caption}>{email ? `Signed in with Google · ${email}` : 'Signed in with Google'}</Label>
        </View>
      </View>
    </Card>

    <Card><View style={styles.photo}>
      <Label style={type.headline}>Profile photo</Label>
      {profile.isPending ? <Loading label="Loading your profile…" />
        : profile.data ? <>
          <ProfilePhotoControl name={profile.data.name} uri={avatarUrl(profile.data.avatarPath)}
            canRemove={Boolean(profile.data.avatarPath)} onChoose={photo => replacePhoto(profile.data!, photo)}
            onRemove={() => removePhoto(profile.data!)} />
          <Label style={styles.caption}>Friends and people in your plans will see this photo.</Label>
        </>
        : <ErrorState message="Couldn’t load your profile photo." onRetry={async () => { await profile.refetch(); }} />}
    </View></Card>

    <View style={styles.group}>
      <Overline>Preferences</Overline>
      <Card style={styles.rows}>
        {PREFERENCES.map((row, index) => <View key={row.label}>
          {index > 0 && <View style={styles.divider} />}
          <Pressable accessibilityRole="button" accessibilityLabel={row.label} onPress={() => router.push(row.href as never)} style={styles.row}>
            <View style={styles.tile} importantForAccessibility="no-hide-descendants"><Feather name={row.icon} size={18} color={color.text} /></View>
            <Label style={[type.subhead, styles.rowLabel]}>{row.label}</Label>
            <Feather name="chevron-right" size={18} color={color.text} accessibilityElementsHidden />
          </Pressable>
        </View>)}
      </Card>
    </View>

    <Card style={styles.rows}>
      <Pressable accessibilityRole="button" accessibilityLabel="Sign out" accessibilityState={{ busy: signingOut }} onPress={() => { void signOut(); }} style={styles.row}>
        <Label style={[type.subhead, styles.rowLabel]}>{signingOut ? 'Signing out…' : 'Sign out'}</Label>
      </Pressable>
      {signOutError && <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>Couldn’t sign out. Try again.</Label>}
      <View style={styles.divider} />
      <Pressable accessibilityRole="button" accessibilityLabel="Delete account" onPress={() => setConfirming(true)} style={styles.row}>
        <Label style={[type.subhead, styles.rowLabel]}>Delete account</Label>
      </Pressable>
    </Card>

    <Sheet title="Delete your account?" visible={confirming} onClose={() => setConfirming(false)}>
      <View style={styles.bullets}>
        <Label style={styles.secondary}>• Groups you own pass to their longest-standing member, or are archived if you’re the only member.</Label>
        <Label style={styles.secondary}>• Plans you organized are cancelled.</Label>
        <Label style={styles.secondary}>• This can’t be undone.</Label>
      </View>
      <Button label="Delete account" errorMessage="Couldn’t delete your account. Nothing was changed. Try again."
        onPress={() => deleteAccountAndClear(client)} />
      <Button label="Cancel" variant="text" onPress={() => setConfirming(false)} />
    </Sheet>
  </Screen>;
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { width: minTap, height: minTap, alignItems: 'center', justifyContent: 'center' },
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  accountText: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { ...type.callout, color: color.textSecondary },
  photo: { gap: space.sm, alignItems: 'center' },
  group: { gap: space.sm },
  rows: { paddingVertical: space.xs, gap: 0 },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  rowLabel: { flex: 1 },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: color.line },
  error: { paddingBottom: space.sm },
  bullets: { gap: space.xs },
});
