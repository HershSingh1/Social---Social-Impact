// Figma 4197:4130 Post an event, location. Searching asks the phone's geocoder, so no coordinates reach us except the
// ones of the place the person picks. "Use my current location" asks for permission only when tapped (rule 6); if it is
// denied, the search and the typed address still work. Picking nothing leaves the draft as it was.
import Feather from '@expo/vector-icons/Feather';
import * as Location from 'expo-location';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Button, Label, Sheet, TextField } from '../../ui';
import { color, minTap, radius, size, space, type } from '../../ui/theme';

export type Place = { location: string; lat?: number; lng?: number };
type Found = { title: string; detail: string; lat: number; lng: number };

const LOCATION_OFF = 'Location is off for Sidequest. Search for a place instead, or turn it on in iPhone Settings.';
const NO_ADDRESS = 'Couldn’t find an address for here. Search for a place instead.';
const MAX_RESULTS = 3;

function describe(address: Location.LocationGeocodedAddress | undefined, lat: number, lng: number): Found | null {
  if (!address) return null;
  const street = [address.streetNumber, address.street].filter(Boolean).join(' ');
  const detail = address.formattedAddress ?? [street, address.city, address.region].filter(Boolean).join(', ');
  const title = address.name && address.name !== street ? address.name : street || detail;
  return title ? { title, detail: detail === title ? '' : detail, lat, lng } : null;
}

async function search(query: string): Promise<Found[]> {
  const points = (await Location.geocodeAsync(query)).slice(0, MAX_RESULTS);
  const found = await Promise.all(points.map(async point => describe((await Location.reverseGeocodeAsync(point))[0], point.latitude, point.longitude)));
  return found.filter((item): item is Found => item !== null);
}

function Row({ icon, title, detail, onPress }: { icon: 'navigation' | 'map-pin'; title: string; detail?: string; onPress: () => void | Promise<void> }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title} onPress={() => { void onPress(); }} style={styles.row}>
    <View style={styles.tile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Feather name={icon} size={size.mapIcon} color={color.text} />
    </View>
    <View style={styles.text}>
      <Label style={type.bodyStrong}>{title}</Label>
      {detail ? <Label style={styles.detail}>{detail}</Label> : null}
    </View>
  </Pressable>;
}

export function PlaceSheet({ visible, onPick, onClose }: { visible: boolean; onPick: (place: Place) => void; onClose: () => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Found[]>([]);
  const [note, setNote] = useState<string>();
  const [searching, setSearching] = useState(false);
  const typed = query.trim();

  async function run() {
    if (!typed) return;
    setSearching(true); setNote(undefined);
    try {
      const found = await search(typed);
      setResults(found);
      if (!found.length) setNote('No places found. You can still use what you typed.');
    } catch {
      setResults([]); setNote('Couldn’t search places. You can still use what you typed.');
    } finally { setSearching(false); }
  }

  async function here() {
    const { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') { setNote(LOCATION_OFF); return; }
    try {
      const { coords } = await Location.getCurrentPositionAsync({});
      const place = describe((await Location.reverseGeocodeAsync(coords))[0], coords.latitude, coords.longitude);
      if (!place) { setNote(NO_ADDRESS); return; }
      onPick({ location: place.detail || place.title, lat: place.lat, lng: place.lng });
    } catch { setNote(NO_ADDRESS); }
  }

  return <Sheet title="Location" visible={visible} onClose={onClose}>
    <TextField label="Search places" value={query} onChangeText={setQuery} placeholder="Name or address" returnKeyType="search" onSubmitEditing={() => { void run(); }} />
    <Button label="Search" variant="secondary" size="small" loading={searching} disabled={!typed} onPress={run} />
    {note && <Label accessibilityRole="alert" style={styles.note}>{note}</Label>}
    <Row icon="navigation" title="Use my current location" onPress={here} />
    {results.map(item => <Row key={`${item.lat},${item.lng}`} icon="map-pin" title={item.title} detail={item.detail}
      onPress={() => onPick({ location: item.detail || item.title, lat: item.lat, lng: item.lng })} />)}
    {typed && <Row icon="map-pin" title={`Use “${typed}”`} detail="Just the words, no map pin" onPress={() => onPick({ location: typed })} />}
  </Sheet>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, paddingVertical: space.xs },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, backgroundColor: color.tileFill,
    borderWidth: 1, borderColor: color.tileBorder, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: space.xxs },
  detail: { ...type.caption, color: color.textSecondary },
  note: { ...type.callout, backgroundColor: color.orangeSoft, color: color.orangeInk, padding: space.md },
});
