// Figma: 4196:3575 Discover → seasonal; 4263:7372 seasonal empty state.
import Feather from '@expo/vector-icons/Feather';
import { router, useLocalSearchParams } from 'expo-router';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { Empty, ErrorState, Label, Loading, Screen } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { collectionState, seasonalIds, useCollections } from '../bucket/collections';
import { cardMeta, DEFAULT_CITY } from './catalog';
import { useExperiences } from './useExperiences';

export default function SeasonalDiscoverScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const collections = useCollections();
  const catalog = useExperiences();
  const entries = catalog.data ?? [];
  const active = collections.data?.filter(collection => collectionState(collection, entries) === 'valid') ?? [];
  const selected = id ? active.find(collection => collection.id === id) : active[0];
  const ids = selected ? seasonalIds(selected, entries) : new Set<string>();
  const items = entries.filter(item => ids.has(item.id));
  const photo = items.find(item => item.image_url)?.image_url;
  const pending = collections.isPending || catalog.isPending;
  const failed = collections.isError || catalog.isError;
  const retry = async () => { await Promise.all([collections.refetch(), catalog.refetch()]); };

  return <Screen tinted>
    <View style={styles.nav}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back" style={styles.back}
        onPress={() => router.canGoBack() ? router.back() : router.replace('/discover')}>
        <Feather name="chevron-left" size={size.tabIcon} color={color.text} />
      </Pressable>
      <View style={styles.title}>
        <Label accessibilityRole="header" style={type.headline}>{selected?.name ?? 'Seasonal ideas'}</Label>
        {!pending && (!failed || selected) && <Label style={styles.meta}>{items.length} {items.length === 1 ? 'pick' : 'picks'}</Label>}
      </View>
      <View style={styles.back} />
    </View>
    {failed && <ErrorState message="Couldn’t load seasonal ideas." onRetry={retry} />}
    {pending ? <Loading label="Loading seasonal ideas…" />
      : !selected ? !failed && <Empty title="No seasonal picks" description="There are no seasonal picks available right now." />
      : <>
        {photo && <Image source={{ uri: photo }} style={styles.hero} accessible={false} />}
        {items.map(item => {
          const { overline, meta } = cardMeta(item, { kind: 'city', city: DEFAULT_CITY });
          return <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name}
            onPress={() => router.push(`/experience/${item.id}`)} style={styles.row}>
            {item.image_url && <Image source={{ uri: item.image_url }} style={styles.thumbnail} accessible={false} />}
            <View style={styles.details}>
              <Label style={styles.meta}>{overline}</Label>
              <Label style={type.headline}>{item.name}</Label>
              <Label style={styles.meta}>{meta}</Label>
            </View>
            <Feather name="chevron-right" size={size.mapIcon} color={color.textSecondary} />
          </Pressable>;
        })}
      </>}
  </Screen>;
}

const styles = StyleSheet.create({
  nav: { flexDirection: 'row', alignItems: 'center' },
  back: { width: minTap, minHeight: minTap, justifyContent: 'center' },
  title: { alignItems: 'center', flex: 1 },
  meta: { ...type.caption, color: color.textSecondary },
  hero: { width: '100%', aspectRatio: 350 / 160, borderRadius: radius.lg },
  thumbnail: { width: size.skeletonThumb, height: size.skeletonThumb, borderRadius: radius.md },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: minTap, gap: space.lg },
  details: { flex: 1, gap: space.xxs },
});
