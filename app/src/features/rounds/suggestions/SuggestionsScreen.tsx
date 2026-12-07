// Figma: 4229:7065 experience detail within Suggestions.
// Figma: 4223:5632 3.5 Group Suggestions · 4230:7050 Suggestions added to vote · 4230:7156 Suggestions alternate time
// Listings that fit the round's committed window, best first. A card opens the shared experience detail; Add to vote is
// a separate 28 pt control with a 44 pt target. Only the organizer changes the shortlist and starts the vote.
// Chips: All · Events · Places · Experiences · Free · Under $25 · Under $50 (kind and price combine). A card shows
// "NN% match" when the server has one, and miles from the device only when location is already allowed.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { supabase } from '@/lib/supabase';
import { formatCardDateLine, formatMoney, joinMeta } from '@/lib/format';
import { Button, Card, Chip, Empty, ErrorState, Loading, Overline, RefreshNotice, Tag } from '@/ui';
import { color, minTap, radius, size, space, type } from '@/ui/theme';
import { roundKey } from '../api';
import { activeRoundKey } from '../../groups/hub';
import { myGroupsKey } from '../../groups/overview';
import { plansHubQueryKey } from '../../plans/hub';
import { RoundCommandError } from '../availability/api';
import { windowLabel } from '../availability/grid';
import { RoundFrame } from '../availability/RoundFrame';
import type { Id, RoundSuggestion } from '../contract';
import { placeText, usePosition } from '../place';
import type { Point } from '../../discovery/catalog';
import {
  ALL_FILTERS, filtersFor, KIND_CHIPS, openVote, setShortlist, suggestionErrorMessage, useSuggestionRound,
  useSuggestions, type ChipFilters,
} from './api';
import { PublicReviews } from '@/features/reviews/PublicReviews';
import { Icon } from '@/ui/Icon';

type Props = {
  viewerId: Id; roundId: Id; onBack: () => void;
  onChangeTime: () => void; onVoteOpened: () => void;
};

const codeOf = (error: unknown) => (error instanceof RoundCommandError ? error.command.code : 'unknown');

export function priceText(item: Pick<RoundSuggestion, 'price_kind' | 'price_min' | 'price_max'>): string | null {
  if (item.price_kind === 'free') return 'Free';
  if (item.price_kind === 'unknown') return null;
  return formatMoney({ min: item.price_min, max: item.price_max });
}

export function SuggestionsScreen({ viewerId, roundId, onBack, onChangeTime, onVoteOpened }: Props) {
  const client = useQueryClient();
  const [detail, setDetail] = useState<RoundSuggestion | null>(null);
  const [chips, setChips] = useState<ChipFilters>(ALL_FILTERS);
  const round = useSuggestionRound(viewerId, roundId);
  const list = useSuggestions(viewerId, roundId, round.data?.selected_window_id ?? null, filtersFor(chips));
  const position = usePosition();
  // The shortlist as the server last returned it, or a local guess while a change is on its way. null: use the read.
  const [shortlist, setLocalShortlist] = useState<Id[] | null>(null);
  const version = useRef<number | null>(null);
  const voteKey = useRef(randomUUID());
  const [pending, setPending] = useState<Id | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const r = round.data;
  const zone = r?.time_zone ?? 'America/Chicago';
  const isOrganizer = r?.organizer_id === viewerId;
  const chosen = shortlist ?? r?.shortlist ?? [];
  const currentVersion = () => version.current ?? list.data?.pages[0]?.version ?? r?.version ?? 0;

  async function resync(message: string) {
    setLocalShortlist(null);
    version.current = null;
    setNotice(message);
    await Promise.all([round.refetch(), list.refetch()]);
  }

  async function toggle(item: RoundSuggestion) {
    if (pending) return;
    const selected = !chosen.includes(item.experience_id);
    const before = shortlist;
    setPending(item.experience_id);
    setNotice(null);
    setLocalShortlist(selected ? [...chosen, item.experience_id] : chosen.filter(id => id !== item.experience_id));
    try {
      const result = await setShortlist(roundId, item.experience_id, selected, currentVersion());
      version.current = result.version;
      setLocalShortlist(result.experience_ids);
    } catch (error) {
      const code = codeOf(error);
      if (code === 'stale_round') await resync(suggestionErrorMessage(code));
      else { setLocalShortlist(before); setNotice(suggestionErrorMessage(code)); }
    } finally {
      setPending(null);
    }
  }

  async function startVote() {
    setNotice(null);
    try {
      await openVote(roundId, currentVersion(), voteKey.current);
      void client.invalidateQueries({ queryKey: roundKey(viewerId, roundId) });
      if (r) void client.invalidateQueries({ queryKey: activeRoundKey(viewerId, r.group_id) });
      void client.invalidateQueries({ queryKey: myGroupsKey });
      void client.invalidateQueries({ queryKey: plansHubQueryKey });
      onVoteOpened();
    } catch (error) {
      const code = codeOf(error);
      if (code === 'stale_round') { await resync(suggestionErrorMessage(code)); return; }
      if (code === 'unknown') throw error;
      setNotice(suggestionErrorMessage(code));
    }
  }

  const items = list.data?.pages.flatMap(p => p.items) ?? [];
  const window = list.data?.pages[0]?.window;
  const subtitle = r && window ? joinMeta([r.group_name && `For ${r.group_name}`, windowLabel(window.start_at, window.end_at, zone)])
    : r?.group_name ? `For ${r.group_name}` : undefined;

  let body;
  let footer;
  if (!r || (!list.data && r.stage === 'shortlisting')) {
    const failed = round.error ?? list.error;
    body = failed
      ? <ErrorState title="Couldn’t load suggestions" message="Check your connection and try again."
        onRetry={async () => { await Promise.all([round.refetch(), list.refetch()]); }} />
      : <Loading variant="skeleton" label="Loading suggestions…" rows={2} />;
  } else if (r.stage !== 'shortlisting') {
    body = <Empty icon="list-checks" title="The vote has started" description="Pick what you’d do and when."
      action={{ label: 'Go to vote', onPress: onVoteOpened }} />;
  } else if (items.length === 0) {
    body = <Empty icon="search" title="No suggestions yet" description="Try another time or adjust your filters" />;
    if (isOrganizer) footer = <Button label="Choose another time" revised onPress={onChangeTime} />;
  } else {
    body = <>
      {list.isRefetchError && <RefreshNotice onRetry={async () => { await list.refetch(); }} />}
      {items.map(item => <SuggestionCard key={item.experience_id} item={item} zone={zone} windowStart={window?.start_at} position={position}
        added={chosen.includes(item.experience_id)} canEdit={isOrganizer} busy={pending === item.experience_id}
        locked={pending !== null} onOpen={() => setDetail(item)} onToggle={() => toggle(item)} />)}
      {list.hasNextPage && <Button label="Show more" variant="secondary" size="small" revised loading={list.isFetchingNextPage}
        onPress={async () => { await list.fetchNextPage(); }} />}
    </>;
    const count = chosen.length;
    footer = isOrganizer
      ? <Button label={`Start vote · ${count} ${count === 1 ? 'option' : 'options'}`} revised disabled={count < 2 || pending !== null}
        errorMessage="Couldn’t start the vote. Try again." onPress={startVote} />
      : <Text style={styles.waiting}>The organizer picks what goes to the vote.</Text>;
  }

  if (detail && r?.stage === 'shortlisting')
    return <SuggestionDetails item={detail} zone={zone} windowStart={window?.start_at} position={position}
      added={chosen.includes(detail.experience_id)} canEdit={isOrganizer} busy={pending !== null} notice={notice}
      onBack={() => setDetail(null)} onToggle={() => toggle(detail)} />;

  return <RoundFrame title="Suggestions" subtitle={subtitle} onBack={onBack} footer={footer} gap={space.md + 2}>
    <Card style={styles.banner}>
      <View style={styles.bannerTile} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Icon name="sparkles" size={size.mapIcon} color={color.text} />
      </View>
      <View style={styles.bannerText}>
        <Text style={type.subhead}>Matched to your whole group</Text>
        <Text style={styles.caption}>Based on members’ interests and quiz answers.</Text>
      </View>
    </Card>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      <Chip label="All" selected={chips.kind === 'all' && chips.price === 'any'} onPress={() => setChips(ALL_FILTERS)} />
      {KIND_CHIPS.map(chip => <Chip key={chip.value} label={chip.label} selected={chips.kind === chip.value}
        onPress={() => setChips(c => ({ ...c, kind: c.kind === chip.value ? 'all' : chip.value }))} />)}
    </ScrollView>
    {notice && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text>}
    {body}
  </RoundFrame>;
}

function SuggestionCard({ item, zone, windowStart, position, added, canEdit, busy, locked, onOpen, onToggle }: {
  item: RoundSuggestion; zone: string; windowStart?: string; position: Point | null; added: boolean; canEdit: boolean; busy: boolean; locked: boolean;
  onOpen: () => void; onToggle: () => void | Promise<void>;
}) {
  const start = item.session?.start_at ?? windowStart;
  const when = start ? formatCardDateLine(start, { timeZone: zone }) : null;
  const meta = joinMeta([priceText(item), placeText(item, position), item.category]);
  const match = item.match_pct === null ? null : `${item.match_pct}% match`;
  return <Card variant="dense" style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={joinMeta([item.name, when, meta, match])}
      accessibilityHint="Opens the activity details" onPress={onOpen} style={styles.cardTap}>
      <SuggestionPhoto item={item} />
      <View style={styles.cardText}>
        {when && <Overline>{when}</Overline>}
        <Text style={styles.name} numberOfLines={2}>{item.name}</Text>
        {meta ? <Text style={styles.caption} numberOfLines={1}>{meta}</Text> : null}
      </View>
    </Pressable>
    <View style={styles.cardActions}>
      <View style={styles.tags}>
        {match && <Tag label={match} variant="outline" />}
      </View>
      {canEdit
        ? <Button size="compact" variant={added ? 'primary' : 'secondary'} label={added ? 'Added to vote' : 'Add to vote'}
          accessibilityLabel={added ? `Added to vote: ${item.name}. Tap to remove` : `Add ${item.name} to vote`}
          loading={busy} disabled={locked && !busy} onPress={onToggle} />
        : added && <Tag label="Added to vote" variant="dark" />}
    </View>
  </Card>;
}

function SuggestionPhoto({ item, large = false }: { item: RoundSuggestion; large?: boolean }) {
  const [failed, setFailed] = useState(false);
  const style = [styles.image, large && styles.hero];
  return item.image_url && !failed
    ? <Image source={{ uri: item.image_url }} style={style} resizeMode="cover" accessible={false}
      onError={() => setFailed(true)} />
    : <View style={[style, styles.placeholder]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name={item.kind === 'event' ? 'calendar' : item.kind === 'place' ? 'map-pin' : 'sparkles'} color={color.orangeInk} size={size.tabIcon} />
      <Text style={styles.caption}>{item.category}</Text>
    </View>;
}

function SuggestionDetails({ item, zone, windowStart, position, added, canEdit, busy, notice, onBack, onToggle }: {
  item: RoundSuggestion; zone: string; windowStart?: string; position: Point | null;
  added: boolean; canEdit: boolean; busy: boolean; notice: string | null;
  onBack: () => void; onToggle: () => Promise<void>;
}) {
  const details = useQuery({
    queryKey: ['suggestion-details', item.experience_id],
    queryFn: async () => {
      const { data, error } = await supabase.from('experiences').select('description, address')
        .eq('id', item.experience_id).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const when = item.session?.start_at ?? windowStart;
  return <RoundFrame title={item.name} onBack={onBack}
    footer={canEdit ? <Button revised loading={busy} label={added ? 'Remove from vote' : 'Add to vote'} onPress={onToggle} /> : undefined}>
    <SuggestionPhoto key={item.experience_id} item={item} large />
    <View style={styles.detailTags}>
      <Tag label={item.category} variant="soft" />
      {priceText(item) && <Tag label={priceText(item)!} variant="accent" />}
      {item.match_pct != null && <Tag label={`${item.match_pct}% match`} variant="outline" />}
    </View>
    {when && <Text style={type.subhead}>{formatCardDateLine(when, { timeZone: zone })}</Text>}
    <Text style={styles.caption}>{joinMeta([details.data?.address, placeText(item, position)])}</Text>
    {details.isPending ? <Loading label="Loading activity details…" /> : details.isError
      ? <ErrorState message="Couldn’t load the activity details." onRetry={async () => { await details.refetch(); }} />
      : details.data?.description && <View style={styles.cardText}>
        <Text accessibilityRole="header" style={type.subhead}>About</Text>
        <Text style={styles.caption}>{details.data.description}</Text>
      </View>}
    <PublicReviews experienceId={item.experience_id} />
    {notice && <Text accessibilityRole="alert" style={styles.notice}>{notice}</Text>}
  </RoundFrame>;
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  bannerTile: { width: size.iconTile, height: size.iconTile, borderRadius: 9, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  bannerText: { flex: 1, gap: space.xxs },
  caption: { ...type.caption, color: color.textSecondary },
  chips: { gap: space.sm },
  notice: { ...type.callout, color: color.orangeInk, backgroundColor: color.orangeSoft, padding: space.md, borderRadius: radius.md },
  card: { gap: space.sm },
  cardTap: { gap: space.sm, minHeight: minTap },
  image: { width: '100%', height: size.skeletonThumb + space.sm, borderRadius: radius.sm, backgroundColor: color.muted },
  hero: { height: 220 },
  detailTags: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  placeholder: { gap: space.xs, alignItems: 'center', justifyContent: 'center', backgroundColor: color.orangeSoft },
  // Card text and actions sit 4 pt in from the image edge (4223:5632).
  cardText: { gap: space.xxs, paddingHorizontal: space.xs },
  name: { ...type.headline, color: color.text },
  tags: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  cardActions: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.xs },
  waiting: { ...type.callout, color: color.textSecondary, textAlign: 'center', paddingVertical: space.sm },
});
