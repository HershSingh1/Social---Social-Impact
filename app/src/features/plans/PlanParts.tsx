// Figma: 4223:5688 3.7 Plan Details & RSVP. The pieces of the plan page: the photo with round Back, Share and •••
// buttons, the icon rows for when, where and tickets, the reply control and the "who's going" row. PlanScreen shows
// every plan, whether a round's vote, a pick or the catalog made it.
import { useState, type ReactNode } from 'react';
import { Image, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatDate, formatTimeRange, joinMeta } from '@/lib/format';
import { AvatarStack } from '@/ui';
import { color, inset, minTap, opacity, radius, shadow, size, space, type } from '@/ui/theme';
import { createLink, planLinkUrl } from './invites';
import type { Plan } from './plan';
import { Icon, type IconName } from '@/ui/Icon';


/** `top` is where the 44 pt hit area starts; `slot` counts buttons in from the edge, so a second one sits beside the first. */
export function HeroButton({ icon, label, onPress, right = false, top = space.xxl, slot = 0 }: {
  icon: IconName; label: string; onPress: () => void; right?: boolean; top?: number; slot?: number;
}) {
  const edge = space.lg + slot * (minTap + space.sm);
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
    style={[styles.circleHit, right ? { right: edge } : { left: edge }, { top }]}>
    <View style={styles.circle}><Icon name={icon} size={size.mapIcon} color={color.text} /></View>
  </Pressable>;
}

/** The listing's photo, or a plain tile when there is none or it fails to load, under Back, Share and, when the person
 * has something to do with the plan, ••• (4387:9667). */
export function PlanHero({ name, imageUrl, onBack, onShare, onMore }: {
  name: string; imageUrl: string | null | undefined; onBack: () => void; onShare: () => void; onMore?: () => void;
}) {
  const [failed, setFailed] = useState(false);
  return <View style={styles.hero}>
    {imageUrl && !failed
      ? <Image source={{ uri: imageUrl }} style={styles.heroImage} accessibilityLabel={`${name} photo`} onError={() => setFailed(true)} />
      : <View style={[styles.heroImage, styles.placeholder]} />}
    <SafeAreaView edges={['top']} style={StyleSheet.absoluteFill} pointerEvents="box-none">
      <View style={styles.heroButtons} pointerEvents="box-none">
        <HeroButton icon="chevron-left" label="Back" onPress={onBack} top={space.xs} />
        <HeroButton icon="share" label="Share plan" onPress={onShare} right top={space.xs} slot={onMore ? 1 : 0} />
        {onMore && <HeroButton icon="ellipsis" label="More options" onPress={onMore} right top={space.xs} />}
      </View>
    </SafeAreaView>
  </View>;
}

export function InfoRow({ icon, title, detail, action, onPress }: {
  icon: IconName; title: string; detail?: string; action?: { label: string; onPress: () => void }; onPress?: () => void;
}) {
  const row = <View style={styles.infoRow}>
    <View style={styles.tile}><Icon name={icon} size={size.mapIcon} color={color.text} /></View>
    <View style={styles.flex}>
      <Text style={type.bodyStrong}>{title}</Text>
      {detail ? <Text style={styles.caption}>{detail}</Text> : null}
    </View>
    {action && <Pressable accessibilityRole="link" accessibilityLabel={action.label} onPress={action.onPress} style={styles.linkHit}>
      <Text style={type.subhead}>{action.label}</Text>
    </Pressable>}
    {onPress && <Icon name="chevron-right" size={size.mapIcon} color={color.textSecondary} />}
  </View>;
  return onPress
    ? <Pressable accessibilityRole="link" accessibilityLabel={joinMeta([title, detail])} onPress={onPress}>{row}</Pressable>
    : <View accessible={!action} accessibilityLabel={joinMeta([title, detail])}>{row}</View>;
}

export type SegmentOption<T extends string> = { value: T; label: string; disabled?: boolean; hint?: string };

/** Yes / Maybe / No. The chosen segment is announced as checked, so the answer is never shown by color alone. */
export function Segmented<T extends string>({ options, selected, busy, disabled = false, onSelect }: {
  options: SegmentOption<T>[]; selected: T | null | undefined; busy?: T | null; disabled?: boolean; onSelect: (value: T) => void;
}) {
  return <View style={styles.segmented} accessibilityRole="radiogroup">
    {options.map(o => {
      const active = selected === o.value;
      const off = disabled || !!o.disabled || !!busy;
      return <Pressable key={o.value} accessibilityRole="radio" accessibilityLabel={o.label}
        accessibilityState={{ checked: active, disabled: off, busy: busy === o.value }} accessibilityHint={o.hint}
        disabled={off} onPress={() => onSelect(o.value)} style={styles.segmentHit}>
        <View style={[styles.segment, active && styles.segmentActive, (disabled || o.disabled) && styles.dim]}>
          <Text style={[type.subhead, { color: active ? color.text : color.textSecondary }]}>{o.label}</Text>
        </View>
      </Pressable>;
    })}
  </View>;
}

/** Avatars, the counts in words and a chevron; opens the full list. */
export function RosterRow({ people, summary, label, onPress }: {
  people: { id: string; name: string; uri?: string }[]; summary: string; label?: string; onPress: () => void;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label ?? `Who’s going: ${summary}`} onPress={onPress} style={styles.card}>
    <AvatarStack people={people.slice(0, 4)} />
    <Text style={[styles.callout, styles.flex]}>{summary}</Text>
    <Icon name="chevron-right" size={size.mapIcon} color={color.textSecondary} />
  </Pressable>;
}

/** A row in the same card style that shows or hides what's under it. */
export function DisclosureRow({ icon, title, open, onToggle, children }: {
  icon: IconName; title: string; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  return <View style={styles.disclosure}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{ expanded: open }} onPress={onToggle} style={styles.card}>
      <View style={styles.tile}><Icon name={icon} size={size.mapIcon} color={color.text} /></View>
      <Text style={[type.bodyStrong, styles.flex]}>{title}</Text>
      <Icon name={open ? 'chevron-up' : 'chevron-down'} size={size.mapIcon} color={color.textSecondary} />
    </Pressable>
    {open && children}
  </View>;
}

/** The system share sheet with the name and time in the viewer's zone. The organizer's share carries an invite link. */
export async function sharePlan(plan: Plan, isOrganizer: boolean) {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const { startAt, endAt } = plan.current;
  const when = `${formatDate(startAt, { timeZone: zone })}, ${formatTimeRange(startAt, endAt, { timeZone: zone, style: 'full' })}`;
  const link = isOrganizer ? ` ${planLinkUrl(await createLink(plan.id))}` : '';
  await Share.share({ message: `${plan.name} · ${when}${link}` });
}

const HERO = 210;
const CIRCLE = 40;
export const planStyles = StyleSheet.create({
  body: { paddingHorizontal: inset.screen, paddingTop: space.md, gap: space.md },
  callout: { ...type.callout, color: color.textSecondary },
  caption: { ...type.caption, color: color.textSecondary },
});
const styles = StyleSheet.create({
  hero: { height: HERO, backgroundColor: color.muted },
  heroImage: { width: '100%', height: '100%' },
  placeholder: { backgroundColor: color.orangeSoft },
  heroButtons: { flex: 1 },
  circleHit: { position: 'absolute', minWidth: minTap, minHeight: minTap, alignItems: 'center', justifyContent: 'center' },
  circle: { width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, backgroundColor: color.bg, alignItems: 'center',
    justifyContent: 'center', boxShadow: [...shadow.card] },
  flex: { flex: 1, gap: space.xxs },
  callout: planStyles.callout,
  caption: planStyles.caption,
  infoRow: { minHeight: minTap, flexDirection: 'row', alignItems: 'center', gap: space.md },
  tile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  linkHit: { minHeight: minTap, minWidth: minTap, justifyContent: 'center' },
  segmented: { flexDirection: 'row', gap: space.xxs, padding: space.xxs + 1, borderRadius: radius.sm, backgroundColor: color.muted },
  segmentHit: { flex: 1, minHeight: minTap, justifyContent: 'center' },
  segment: { minHeight: size.buttonCompact + space.xs, borderRadius: radius.sm - 2, alignItems: 'center', justifyContent: 'center' },
  segmentActive: { backgroundColor: color.bg, boxShadow: [...shadow.card] },
  dim: { opacity: opacity.disabled },
  card: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: minTap, padding: space.md,
    backgroundColor: color.bg, borderRadius: radius.lg, boxShadow: [...shadow.card] },
  disclosure: { gap: space.md },
});
