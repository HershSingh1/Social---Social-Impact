// Native Share for one photo, only from an explicit tap on "Share photo". This is not share_album_item, which changes who
// in the app can see the photo. The photo is fetched through a fresh short-lived signed link, saved to the cache just for
// the share sheet, and deleted afterwards, so no link is handed to another app and no copy is left on the phone. Nothing
// here logs a link, a path or a photo (rule 8).
import { randomUUID } from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import { Share } from 'react-native';
import { signedPhotoUrl } from './api';

export type ShareResult = 'shared' | 'dismissed';

export async function shareAlbumPhoto(path: string): Promise<ShareResult> {
  const url = await signedPhotoUrl(path);
  const file = await File.downloadFileAsync(url, new File(Paths.cache, `share-${randomUUID()}.jpg`));
  try {
    const result = await Share.share({ url: file.uri });
    return result.action === Share.sharedAction ? 'shared' : 'dismissed';
  } finally {
    try { file.delete(); } catch { /* the system clears the cache anyway */ }
  }
}

export const SHARE_FAILED = 'Couldn’t open sharing for this photo. Try again.';
export const SHARE_NOTE = 'Sharing sends a copy of this photo outside Sidequest. It is separate from who in the group can see it here.';
