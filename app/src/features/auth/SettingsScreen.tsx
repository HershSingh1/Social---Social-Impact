// Figma: Settings 4170:1141 (NavBar, 12 pt between blocks) and Confirm · Delete account 4170:1299 (file 2kbelG2zUMSgjLrSy0YLUF).
// Rows: Notifications, Calendar and Location sharing, each with its current value. Preferences, Budget, the activity quiz
// and the bucket list left Settings (F17). The profile photo moved into a sheet opened from the account card's photo.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { avatarUrl } from '../../lib/avatar';
import { Avatar, Button, Card, ErrorState, Label, Loading, NavBar, NavIconButton, Overline, Sheet } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';
import { NavScreen } from './NavScreen';
import { deleteAccountAndClear, signOutAndClear } from '../profile/privateState';
import { loadOwnProfile, ownProfileKey, saveAvatarPath, type OwnProfile } from './api';
import { useOptionalAuth } from './authContext';
import { ProfilePhotoControl } from './ProfilePhotoControl';
import { deleteProfilePhoto, uploadProfilePhoto, type ImageResult } from './photo';
import { calendarAccessKey } from '../calendar/CalendarCard';
import { getAccess as getCalendarAccess } from '../calendar/device';
import { useMyLocationShares } from '../discovery/groupLocation';
import { GroupLocationSheet } from '../discovery/GroupLocationSheet';
import { getAccess as getNotificationAccess } from '../notifications/device';
import { notificationAccessKey } from '../notifications';
import { Icon, type IconName } from '@/ui/Icon';

export function SettingsScreen() {
  const [confirming, setConfirming] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const client = useQueryClient();
  const session = useOptionalAuth()?.session;
  const email = session?.user.email;
  const profile = useQuery({ queryKey: ownProfileKey, queryFn: loadOwnProfile });
  const notifications = useQuery({ queryKey: notificationAccessKey, queryFn: getNotificationAccess, staleTime: 0 });
  const calendar = useQuery({ queryKey: calendarAccessKey, queryFn: getCalendarAccess, staleTime: 0 });
  const locations = useMyLocationShares(session?.user.id);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const sharing = locations.data?.length ?? 0;
  const rows: { icon: IconName; label: string; value?: string; onPress: () => void }[] = [
    { icon: 'bell', label: 'Notifications', value: notifications.data && (notifications.data === 'granted' ? 'On' : 'Off'),
      onPress: () => router.push('/notification-settings') },
    { icon: 'calendar', label: 'Calendar', value: calendar.data && (calendar.data === 'granted' ? 'Apple Calendar' : 'Off'),
      onPress: () => router.push('/notification-settings') },
    { icon: 'map-pin', label: 'Location sharing', value: locations.data && (sharing ? `${sharing} ${sharing === 1 ? 'group' : 'groups'}` : 'Off'),
      onPress: () => setLocationOpen(true) },
  ];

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

  const nav = <NavBar title="Settings"
    left={<NavIconButton label="Back" onPress={() => router.back()} icon={<Icon name="chevron-left" size={24} color={color.text} />} />} />;
  return <NavScreen nav={nav} gap={space.md}>
    <Card>
      <View style={styles.account}>
        {profile.data && <Pressable accessibilityRole="button" accessibilityLabel="Change profile photo" onPress={() => setPhotoOpen(true)}>
          <Avatar name={profile.data.name} uri={avatarUrl(profile.data.avatarPath)} size="md" />
        </Pressable>}
        <View style={styles.accountText}>
          <Label style={type.bodyStrong}>{profile.data?.name ?? 'Your account'}</Label>
          <Label style={styles.caption}>{email ? `Signed in with Google · ${email}` : 'Signed in with Google'}</Label>
        </View>
      </View>
    </Card>

    <View style={styles.group}>
      <Overline>Preferences</Overline>
      <Card style={styles.rows}>
        {rows.map((row, index) => <View key={row.label}>
          {index > 0 && <View style={styles.divider} />}
          <Pressable accessibilityRole="button" accessibilityLabel={row.value ? `${row.label}, ${row.value}` : row.label} onPress={row.onPress} style={styles.row}>
            <View style={styles.tile} importantForAccessibility="no-hide-descendants"><Icon name={row.icon} size={18} color={color.text} /></View>
            <Label style={[type.subhead, styles.rowLabel]}>{row.label}</Label>
            {row.value && <Label style={[type.subhead, styles.value]}>{row.value}</Label>}
            <Icon name="chevron-right" size={18} color={color.text} accessibilityElementsHidden />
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

    <Sheet title="Profile photo" visible={photoOpen} onClose={() => setPhotoOpen(false)}>
      {profile.isPending ? <Loading label="Loading your profile…" />
        : profile.data ? <View style={styles.photo}>
          <ProfilePhotoControl name={profile.data.name} uri={avatarUrl(profile.data.avatarPath)}
            canRemove={Boolean(profile.data.avatarPath)} onChoose={photo => replacePhoto(profile.data!, photo)}
            onRemove={() => removePhoto(profile.data!)} />
          <Label style={styles.caption}>Friends and people in your plans will see this photo.</Label>
        </View>
        : <ErrorState message="Couldn’t load your profile photo." onRetry={async () => { await profile.refetch(); }} />}
    </Sheet>
    {session && <GroupLocationSheet visible={locationOpen} onClose={() => setLocationOpen(false)} userId={session.user.id} />}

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
  </NavScreen>;
}

const styles = StyleSheet.create({
  account: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  accountText: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  secondary: { ...type.callout, color: color.textSecondary },
  photo: { gap: space.sm, alignItems: 'center' },
  group: { gap: space.sm },
  rows: { paddingVertical: space.xs, gap: 0 },
  row: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm },
  rowLabel: { flex: 1 },
  value: { color: color.textSecondary },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  divider: { height: 1, backgroundColor: color.line },
  error: { paddingBottom: space.sm },
  bullets: { gap: space.xs },
});
