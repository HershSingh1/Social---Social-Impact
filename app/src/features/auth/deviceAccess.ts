// Location, Notifications and Contacts for the Permissions card on 1.5 Calendar (4208:4707).
import * as Contacts from 'expo-contacts';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';

export type DeviceAccess = 'location' | 'notifications' | 'contacts';
type PermissionResult = { granted: boolean };

const check: Record<DeviceAccess, () => Promise<PermissionResult>> = {
  location: () => Location.getForegroundPermissionsAsync(),
  notifications: () => Notifications.getPermissionsAsync(),
  contacts: () => Contacts.getPermissionsAsync(),
};
const ask: Record<DeviceAccess, () => Promise<PermissionResult>> = {
  location: () => Location.requestForegroundPermissionsAsync(),
  notifications: () => Notifications.requestPermissionsAsync(),
  contacts: () => Contacts.requestPermissionsAsync(),
};

/** Whether iOS already allows it, so a toggle starts on for something granted earlier. */
export async function hasDeviceAccess(kind: DeviceAccess): Promise<boolean> {
  try { return (await check[kind]()).granted; } catch { return false; }
}

/** Asks iOS. Only called when the person turns the toggle on. iOS shows its prompt once; after a "Don't Allow" this resolves false. */
export async function requestDeviceAccess(kind: DeviceAccess): Promise<boolean> {
  try { return (await ask[kind]()).granted; } catch { return false; }
}
