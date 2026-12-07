import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator, Animated, Easing, Image, KeyboardAvoidingView, Modal, Platform, Pressable,
  ScrollView, StyleSheet, Text, TextInput, View, type StyleProp, type TextInputProps, type TextProps, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { color, inset, minTap, opacity, radius, screenGradient, shadow, size, space, type } from './theme';
import { useReducedMotion } from './motion';
import { Icon, type IconName } from '@/ui/Icon';

export { NavBar, NavIconButton } from './NavBar';
export { Segmented } from './Segmented';
export { Toast, useToast } from './Toast';
export { Toggle } from './Toggle';

export function Label({ style, ...props }: TextProps) {
  return <Text {...props} style={[styles.bodyText, style]} />;
}

const DEFAULT_ERROR = 'Couldn’t finish. Try again.';

type ButtonProps = {
  label: string;
  /** Shown while the press is in flight, in place of the label plus an ellipsis. */
  busyLabel?: string;
  accessibilityLabel?: string;
  variant?: 'primary' | 'secondary' | 'text';
  /** `compact` is the 28 pt in-row action (Vote, Add, Try again) with a 44 pt tap area. */
  size?: 'large' | 'small' | 'compact';
  /** The revised 12 pt corner from the text guide (4212:5070). Small buttons keep 10 pt until their screens move. */
  revised?: boolean;
  loading?: boolean;
  disabled?: boolean;
  /** What to show under the button when `onPress` throws. A function gets the error, so a feature can
   * say "Voting closed" or "This plan changed" instead of the generic message. */
  errorMessage?: string | ((error: unknown) => string);
  onPress: () => void | Promise<void>;
};

// The visible button is 52 pt (large), 36 pt (small) or 28 pt (compact), as in Figma. The pressable around it is
// never smaller than 44 x 44 pt, so the tap target and the layout box both meet the accessibility rule. A button
// inside a tappable card is its own accessible element and takes its own touches, so it never opens the card.
export function Button({ label, busyLabel, accessibilityLabel = label, variant = 'primary', size: buttonSize = 'large',
  revised = false, loading = false, disabled = false, errorMessage = DEFAULT_ERROR, onPress }: ButtonProps) {
  const locked = useRef(false);
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const busy = loading || pending;
  const foreground = variant === 'primary' ? color.onPrimary : color.text;
  const small = buttonSize !== 'large';
  const sizeStyle = buttonSize === 'compact' ? styles.buttonCompact : small ? styles.buttonSmall : styles.buttonLarge;
  async function press() {
    if (locked.current || disabled || busy) return;
    locked.current = true;
    setPending(true);
    setFailure(null);
    try { await onPress(); }
    catch (error) { setFailure(typeof errorMessage === 'function' ? errorMessage(error) : errorMessage); }
    finally { locked.current = false; setPending(false); }
  }
  return <View style={styles.gap}>
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy}
      onPress={() => { void press(); }} style={styles.hitArea}>
      {({ pressed }) => <View style={[styles.control, sizeStyle, revised && styles.revised, styles[variant],
        variant === 'primary' && !disabled && styles.buttonShadow,
        variant === 'secondary' && small && !disabled && styles.buttonSecondaryShadow, pressed && styles.pressed, disabled && styles.disabled]}>
        {busy && <ActivityIndicator color={foreground} accessible={false} />}
        <Label style={[small ? type.subhead : type.headline, styles.buttonText, { color: foreground }]}>
          {busy ? busyLabel ?? `${label}…` : label}
        </Label>
      </View>}
    </Pressable>
    {failure && <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{failure}</Label>}
  </View>;
}

type FieldProps = Omit<TextInputProps, 'value' | 'onChangeText'> & {
  label: string; value: string; onChangeText: (value: string) => void; error?: string;
  /** The revised 12 pt corner from the text guide (4212:5070). */
  revised?: boolean;
};
export function TextField({ label, error, style, revised = false, accessibilityLabel = label, ...props }: FieldProps) {
  return <View style={styles.fieldWrap}>
    <Label style={styles.fieldLabel}>{label}</Label>
    <TextInput {...props} accessibilityLabel={accessibilityLabel}
      accessibilityHint={error ? `Error: ${error}` : props.accessibilityHint}
      placeholderTextColor={color.textMuted}
      style={[styles.input, props.multiline && styles.inputMultiline, revised && styles.revised, error ? styles.inputError : null, style]} />
    {error && <FieldError>{error}</FieldError>}
  </View>;
}

/** The message under a field that failed validation (Field/Error 4186:1637): Caption 12/16 in accent/orange-ink, 6 pt
 * below the field. Pair it with `fieldErrorBorder` on the field itself. */
export function FieldError({ children }: { children: string }) {
  return <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.fieldError}>{children}</Label>;
}

/** The 1 pt accent/orange-ink border a field gets while it has an error (4186:1637, 4191:1825). */
export const fieldErrorBorder = { borderColor: color.orangeInk } as const;

// 34 pt tall in Figma; the pressable around it is 44 pt.
// Figma 4.1 Discover · parity (4322:7779): selected is amber (#ffdfa6, 1.5 #eda545 border, soft amber shadow), unselected
// is white with a 1 pt #e2cbcf border. No check mark, as in Figma; screen readers get the checked state.
// `variant` is kept so existing callers compile; the amber fill now belongs to the selected state, not to a variant.
// `solid` is the edit-interests chip (4209:5305): selected fills fill/primary with white text.
// `warm` is the chip on 6.2 Album's "How was it?" card (4208:5403): selected fills yellow with an orange 1.5 pt border, no shadow.
export function Chip({ label, selected = false, disabled = false, variant = 'default', onPress }: {
  label: string; selected?: boolean; disabled?: boolean; variant?: 'default' | 'quick' | 'warm' | 'solid'; onPress: () => void;
}) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={label}
    accessibilityState={{ checked: selected, disabled }} disabled={disabled} onPress={onPress}
    style={[styles.hitArea, styles.hug]}>
    <View style={[styles.chip, selected ? (variant === 'warm' ? styles.chipWarm : variant === 'solid' ? styles.chipSolid : styles.chipSelected) : styles.chipDefault,
      disabled && styles.disabled]}>
      <Label style={[type.subhead, { color: selected ? (variant === 'solid' ? color.onPrimary : color.primary) : color.text }]}>{label}</Label>
    </View>
  </Pressable>;
}

// Padding: `default` is 16 on all sides and `dense` 12 (vote options, results), per the text guide (4212:5070).
// Leaving `variant` out keeps the original 16 x 12 padding so existing screens don't move until they migrate.
export function Card({ children, variant, style }: {
  children: ReactNode; variant?: 'default' | 'dense'; style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, variant && { padding: variant === 'dense' ? inset.cardDense : inset.card }, style]}>
    {children}
  </View>;
}

type AvatarSize = keyof typeof size.avatar;

/** Up to two initials, first and last word, as in the 6.3 Profile and 6.1 Activity avatars ("Maya Kim" → "MK"). */
function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const first = (word?: string) => (word ? Array.from(word)[0].toLocaleUpperCase() : '');
  return (first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : '')) || '?';
}

// Initials avatars alternate between pink and amber (Lobby → Remind Sam 4192:3149). The pick comes from the first
// letter of the name, so a person keeps their color everywhere and it doesn't flip while they type their name.
export function avatarFill(name: string): string {
  const first = name.trim().toLocaleLowerCase().codePointAt(0) ?? 0;
  return first % 2 === 0 ? color.avatarPink : color.avatarAmber;
}

export function Avatar({ name, uri, size: avatarSize = 'md' }: { name: string; uri?: string; size?: AvatarSize }) {
  const [failedUri, setFailedUri] = useState<string>();
  const px = size.avatar[avatarSize];
  return <View accessible accessibilityRole="image" accessibilityLabel={name}
    style={[styles.avatar, { width: px, height: px, borderRadius: px / 2, borderWidth: avatarSize === 'xs' ? 1.5 : 2,
      backgroundColor: avatarFill(name) }]}>
    {uri && failedUri !== uri
      ? <Image source={{ uri }} style={styles.photoFill} onError={() => setFailedUri(uri)} accessible={false} />
      // The initial sits inside a fixed circle, so it ignores the system text size.
      : <Text maxFontSizeMultiplier={1} style={[type.captionStrong, styles.initial,
        { fontSize: Math.round(px * (initials(name).length > 1 ? 0.32 : 0.4)), lineHeight: Math.round(px * 0.5) }]}>
        {initials(name)}
      </Text>}
  </View>;
}

// Overlap is 30% of the avatar width, as in the Figma stacks (7 pt on 24 pt avatars, 10 pt on 32 pt).
export function AvatarStack({ people, size: avatarSize = 'sm' }: {
  people: { id: string; name: string; uri?: string }[]; size?: AvatarSize;
}) {
  const overlap = -Math.round(size.avatar[avatarSize] * inset.avatarOverlap);
  return <View style={styles.stack} accessible accessibilityLabel={people.map(p => p.name).join(', ')}>
    {people.map((person, index) => <View key={person.id} style={index > 0 && { marginLeft: overlap }}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Avatar {...person} size={avatarSize} />
    </View>)}
  </View>;
}

// Status is always in the label, never only in the style.
// `soft` is the pink category tag and `accent` the orange price tag on 4.4 Event detail (4169:346, 4169:347).
const tagInk = { neutral: color.textSecondary, outline: color.textSecondary, dark: color.onPrimary, accent: color.orangeInk, soft: color.greenInk };

export function Tag({ label, variant = 'neutral' }: { label: string; variant?: keyof typeof tagInk }) {
  return <View style={[styles.tag, styles[`tag_${variant}`]]}>
    <Label style={[type.captionStrong, { color: tagInk[variant] }]}>{label}</Label>
  </View>;
}

// Every screen sits on the pink fade from 2.1 Home · revised (4208:4869). `tinted` is kept for existing call sites;
// it used to switch the fade on for onboarding only. `footer` is a bar pinned under the scrolling content, with a
// line above it, as on Join with Code.
export function Screen({ children, footer }: { children: ReactNode; tinted?: boolean; footer?: ReactNode }) {
  return <SafeAreaView style={styles.screen}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
      {footer && <View style={styles.footerBar}>{footer}</View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const SHEET_OFFSCREEN = 600;
// iOS reports the dismissal through Modal's onDismiss. Android has none, and tests render no native modal, so those
// call back as soon as the sheet unmounts. On iOS a timer backs up onDismiss in case it never arrives.
const DISMISS_FALLBACK_MS = 300;

function useClosedCallback(mounted: boolean, onClosed: (() => void) | undefined) {
  const latest = useRef(onClosed);
  const pending = useRef(false);
  const wasMounted = useRef(mounted);
  useEffect(() => { latest.current = onClosed; }, [onClosed]);
  const fire = useCallback(() => {
    if (!pending.current) return;
    pending.current = false;
    latest.current?.();
  }, []);
  useEffect(() => {
    const closing = wasMounted.current && !mounted;
    wasMounted.current = mounted;
    if (!closing) { if (mounted) pending.current = false; return; }
    pending.current = true;
    if (Platform.OS !== 'ios' || process.env.NODE_ENV === 'test') { fire(); return; }
    const timer = setTimeout(fire, DISMISS_FALLBACK_MS);
    return () => clearTimeout(timer);
  }, [mounted, fire]);
  return fire;
}

// Overlay/Sheet (4186:1542, action menu 4192:2032). The scrim fades in while the sheet slides up, and both run in
// reverse before the sheet is removed, so it never just vanishes. Tapping the dimmed area closes the sheet, like
// Close, Android Back and the screen reader escape gesture. The backdrop is hidden from screen readers.
// Figma sheets have no Close button: they close from the scrim, a swipe or their own Cancel. The grabber doubles as
// an accessible Close for screen readers. `closePlacement="bottom"` adds a full-width Cancel under the content, as on
// the Create menu. If content supplies its own dismiss button, pass `showClose={false}`.
// `onClosed` runs once the sheet is fully gone. iOS presents one modal at a time and drops a sheet or system picker
// that is asked to appear while another is still leaving, so anything that opens next waits for it.
export function Sheet({ title, visible, onClose, onClosed, children, leading, showClose = true, closePlacement = 'none' }: {
  title: string; visible: boolean; onClose: () => void; onClosed?: () => void; children: ReactNode; leading?: ReactNode;
  showClose?: boolean; closePlacement?: 'none' | 'bottom';
}) {
  const [mounted, setMounted] = useState(visible);
  const closed = useClosedCallback(mounted, onClosed);
  const [progress] = useState(() => new Animated.Value(0));
  // Reduce Motion skips the movement. Unit tests do too, so a closed sheet is gone at once rather than 200 ms later.
  const instant = useReducedMotion() || process.env.NODE_ENV === 'test';
  if (visible && !mounted) setMounted(true);
  if (!visible && mounted && instant) setMounted(false);
  useEffect(() => {
    if (!mounted) return;
    if (instant) { progress.setValue(visible ? 1 : 0); return; }
    const animation = visible
      ? Animated.spring(progress, { toValue: 1, useNativeDriver: true, damping: 26, stiffness: 260, mass: 1 })
      : Animated.timing(progress, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true });
    animation.start(({ finished }) => { if (finished && !visible) setMounted(false); });
    return () => animation.stop();
  }, [visible, mounted, progress, instant]);
  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [SHEET_OFFSCREEN, 0] });
  const scrim = progress.interpolate({ inputRange: [0, 1], outputRange: [0, 0.5] });
  return <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} onDismiss={closed}>
    <View style={styles.sheetRoot}>
      <Animated.View style={[styles.backdrop, { opacity: scrim }]}>
        <Pressable style={styles.flex} onPress={onClose} accessible={false} testID="sheet-backdrop"
          importantForAccessibility="no-hide-descendants" accessibilityElementsHidden />
      </Animated.View>
      <Animated.View style={[styles.sheetFrame, { transform: [{ translateY }] }]}>
        <SafeAreaView edges={['bottom']} style={styles.sheet} accessibilityViewIsModal onAccessibilityEscape={onClose}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
            <ScrollView contentContainerStyle={styles.sheetContent} keyboardShouldPersistTaps="handled">
              {showClose
                ? <Pressable accessibilityRole="button" accessibilityLabel={`Close ${title}`} onPress={onClose} hitSlop={space.lg}
                  style={styles.grabber} />
                : <View style={styles.grabber} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />}
              {leading}
              <Label accessibilityRole="header" style={type.title2}>{title}</Label>
              {children}
              {showClose && closePlacement === 'bottom'
                && <Button label="Cancel" accessibilityLabel={`Cancel, close ${title}`} variant="text" onPress={onClose} />}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Animated.View>
    </View>
  </Modal>;
}

// Shared states (Figma: Loading Discover 4175:1254, Empty Activity 4175:1518, Error Home kept content 4175:1742,
// Error Group hub nothing loaded 4175:2022). Each looks different so people can tell a first load, an empty
// result, a first-load failure and a failed refresh apart.

function StateIcon({ name, tile }: { name: IconName; tile: 'state' | 'notice' }) {
  return <View style={tile === 'state' ? styles.stateTile : styles.noticeTile}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Icon name={name} size={tile === 'state' ? size.tabIcon : size.mapIcon} color={color.text} />
  </View>;
}

function SkeletonRows({ rows }: { rows: number }) {
  return <View style={styles.skeletonList}>
    {Array.from({ length: rows }, (_, row) => <View key={row} style={styles.skeletonCard}>
      <View style={styles.skeletonThumb} />
      <View style={styles.skeletonLines}>
        {['35%', '75%', '55%', '45%'].map(width => <View key={width} style={[styles.skeletonLine, { width: width as `${number}%` }]} />)}
      </View>
    </View>)}
  </View>;
}

// `skeleton` stands in for a list of cards while it loads (Loading Discover). The default spinner is unchanged.
export function Loading({ label = 'Loading…', variant = 'spinner', rows = 3 }: {
  label?: string; variant?: 'spinner' | 'skeleton'; rows?: number;
}) {
  if (variant === 'skeleton') return <View accessible accessibilityLabel={label} accessibilityState={{ busy: true }}>
    <SkeletonRows rows={rows} />
  </View>;
  return <View style={styles.state} accessibilityState={{ busy: true }} accessible accessibilityLabel={label}>
    <ActivityIndicator color={color.primary} /><Label>{label}</Label>
  </View>;
}

type StateAction = { label: string; onPress: () => void | Promise<void> };

// With an `icon` or `action`, the empty state is centered under an icon tile (Empty Activity). Without them it
// keeps the original left-aligned layout.
export function Empty({ title, description, icon, action }: {
  title: string; description: string; icon?: IconName; action?: StateAction;
}) {
  if (!icon && !action) return <View style={styles.state}><Label style={type.title2}>{title}</Label><Label>{description}</Label></View>;
  return <View style={styles.centered}>
    {icon && <StateIcon name={icon} tile="state" />}
    <Label accessibilityRole="header" style={styles.stateTitle}>{title}</Label>
    <Label style={[type.callout, styles.centeredText, { color: color.textSecondary }]}>{description}</Label>
    {action && <Button label={action.label} variant="secondary" size="small" revised onPress={action.onPress} />}
  </View>;
}

// Nothing loaded yet and the load failed. Passing `title` gives the centered full-retry state (Error Group hub,
// "Couldn’t load plans"); without it this is the original message and Try again. Retrying never owns or clears
// feature state.
export function ErrorState({ message, onRetry, title, icon = 'circle-help', retryLabel = 'Try again' }: {
  message: string; onRetry: () => void | Promise<void>; title?: string; icon?: IconName; retryLabel?: string;
}) {
  if (!title) return <View style={styles.state}>
    <Label accessibilityRole="alert" accessibilityLiveRegion="polite">{message}</Label>
    <Button label={retryLabel} variant="secondary" onPress={onRetry} />
  </View>;
  return <View style={styles.centered}>
    <StateIcon name={icon} tile="state" />
    <Label accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.stateTitle}>{title}</Label>
    <Label style={[type.callout, styles.centeredText, { color: color.textSecondary }]}>{message}</Label>
    <Button label={retryLabel} variant="secondary" size="small" revised onPress={onRetry} />
  </View>;
}

// A refresh failed but earlier content is still on screen (Error Home kept content). Render it above that content
// and keep the content; Try again refetches the same query.
export function RefreshNotice({ onRetry, title = 'Couldn’t refresh', message = 'Showing what was here before.' }: {
  onRetry: () => void | Promise<void>; title?: string; message?: string;
}) {
  return <View style={styles.notice}>
    <StateIcon name="circle-help" tile="notice" />
    <View style={styles.noticeText} accessible accessibilityRole="alert" accessibilityLiveRegion="polite"
      accessibilityLabel={`${title}. ${message}`}>
      <Label style={type.subhead}>{title}</Label>
      <Label style={styles.secondaryText}>{message}</Label>
    </View>
    <Button label="Try again" accessibilityLabel={`Try again: ${title.toLowerCase()}`} variant="secondary" size="compact" onPress={onRetry} />
  </View>;
}

// The card date line and section labels. The overline style uppercases the text, so pass normal case.
export function Overline({ style, ...props }: TextProps) {
  return <Label {...props} style={[type.overline, { color: color.textSecondary }, style]} />;
}

const styles = StyleSheet.create({
  bodyText: { ...type.body, color: color.text, flexShrink: 1 },
  gap: { gap: space.xs },
  flex: { flex: 1 },
  // Vertical padding on the visible controls is absorbed by their Figma heights at normal text size and gives
  // enlarged text room to breathe at 200% (a 22 pt line + 8 + 8 = 38 pt, under the 52 and 36 pt minimums).
  // Hit area: never smaller than 44 x 44 pt, whatever size the visible control is.
  hitArea: { minHeight: minTap, minWidth: minTap, justifyContent: 'center' },
  hug: { alignSelf: 'flex-start' }, // a chip is as wide as its label (64 pt for "Label" in Figma), not the whole row
  control: { alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space.sm },
  buttonLarge: { minHeight: size.buttonLarge, minWidth: minTap, paddingHorizontal: inset.buttonLarge, paddingVertical: space.sm, borderRadius: radius.md },
  buttonSmall: { minHeight: size.buttonSmall, minWidth: minTap, paddingHorizontal: inset.buttonSmall, paddingVertical: space.sm, borderRadius: radius.sm },
  // 28 pt at normal text size; the 4 pt vertical padding lets it grow at 200% text instead of clipping.
  buttonCompact: { minHeight: size.buttonCompact, paddingHorizontal: inset.buttonSmall, paddingVertical: space.xs, borderRadius: radius.md },
  revised: { borderRadius: radius.md },
  primary: { backgroundColor: color.primary },
  secondary: { backgroundColor: color.bg, borderColor: color.lineStrong, borderWidth: 1 },
  text: { backgroundColor: 'transparent' },
  buttonShadow: { boxShadow: [...shadow.button] },
  buttonSecondaryShadow: { boxShadow: [...shadow.buttonSecondary] },
  buttonText: { textAlign: 'center' },
  pressed: { opacity: opacity.pressed },
  disabled: { opacity: opacity.disabled },
  fieldWrap: { gap: inset.fieldGap },
  fieldLabel: { ...type.subhead, color: color.textSecondary },
  fieldError: { ...type.caption, color: color.orangeInk },
  inputError: fieldErrorBorder,
  input: { ...type.input, color: color.text, minHeight: size.field, paddingHorizontal: inset.field, paddingVertical: space.sm, backgroundColor: color.bg,
    borderWidth: 1, borderColor: color.searchBorder, borderRadius: radius.sm, boxShadow: [...shadow.field] },
  inputMultiline: { lineHeight: type.body.lineHeight },
  chip: { minHeight: size.chip, paddingHorizontal: inset.chip, paddingVertical: space.sm, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center' },
  chipDefault: { backgroundColor: color.bg, borderWidth: 1, borderColor: color.lineStrong,
    boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 3, color: 'rgba(67,29,45,0.06)' }] },
  chipSelected: { backgroundColor: color.quickChip, borderWidth: 1.5, borderColor: color.quickChipBorder,
    boxShadow: [{ offsetX: 0, offsetY: 3, blurRadius: 8, spreadDistance: -1, color: 'rgba(201,130,42,0.22)' }] },
  chipWarm: { backgroundColor: color.quickChip, borderWidth: 1.5, borderColor: color.quickChipBorder },
  chipSolid: { backgroundColor: color.primary, borderWidth: 1, borderColor: color.primary },
  card: { paddingHorizontal: inset.cardX, paddingVertical: inset.cardY, gap: space.md, backgroundColor: color.bg,
    borderRadius: radius.lg, boxShadow: [...shadow.card] },
  // Initials avatar (4192:3149): pink or amber fill, 2 pt white border, ink #431d2d.
  avatar: { borderColor: color.bg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  initial: { color: color.primary },
  photoFill: { width: '100%', height: '100%' },
  stack: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  tag: { alignSelf: 'flex-start', minHeight: size.tag, paddingHorizontal: inset.tag, paddingVertical: space.xs, borderRadius: radius.xs,
    alignItems: 'center', justifyContent: 'center' },
  tag_neutral: { backgroundColor: color.surface },
  tag_dark: { backgroundColor: color.primary },
  tag_outline: { borderWidth: 1, borderColor: color.lineStrong },
  // Recommended on 3.1 New Plan (4223:5388): orange-soft fill with the tile border.
  tag_accent: { backgroundColor: color.orangeSoft, borderWidth: 1, borderColor: color.tileBorder },
  tag_soft: { backgroundColor: color.greenSoft, borderWidth: 1, borderColor: color.softTagBorder },
  screen: { flex: 1, backgroundColor: color.bg, experimental_backgroundImage: screenGradient },
  footerBar: { paddingHorizontal: inset.screen, paddingTop: space.md, paddingBottom: space.xs, backgroundColor: color.bg,
    borderTopWidth: 1, borderTopColor: color.line },
  content: { paddingHorizontal: inset.screen, paddingVertical: space.lg, gap: space.lg, flexGrow: 1 },
  state: { padding: space.lg, gap: space.md },
  centered: { alignItems: 'center', paddingHorizontal: inset.screen, paddingVertical: space.xxl, gap: space.sm },
  centeredText: { textAlign: 'center' },
  stateTitle: { ...type.title2, textAlign: 'center' },
  stateTile: { width: size.thumb, height: size.thumb, borderRadius: radius.md, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center', marginBottom: space.xs },
  noticeTile: { width: size.iconTile, height: size.iconTile, borderRadius: radius.sm, borderWidth: 1, borderColor: color.tileBorder,
    backgroundColor: color.tileFill, alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.lg, backgroundColor: color.bg,
    borderRadius: radius.lg, boxShadow: [...shadow.card] },
  noticeText: { flex: 1, gap: space.xxs },
  secondaryText: { ...type.caption, color: color.textSecondary },
  skeletonList: { gap: space.md, paddingVertical: space.lg },
  skeletonCard: { flexDirection: 'row', gap: space.md, padding: space.md, backgroundColor: color.bg, borderRadius: radius.lg,
    boxShadow: [...shadow.card] },
  skeletonThumb: { width: size.skeletonThumb, height: size.skeletonThumb, borderRadius: radius.md, backgroundColor: color.muted },
  skeletonLines: { flex: 1, gap: space.sm, paddingTop: space.xs },
  skeletonLine: { height: space.md, borderRadius: radius.xs, backgroundColor: color.muted },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: color.overlay },
  sheetFrame: { maxHeight: '100%' },
  sheet: { maxHeight: '100%', backgroundColor: color.bg, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl },
  sheetContent: { paddingTop: inset.sheetTop, paddingHorizontal: inset.sheetX, paddingBottom: inset.sheetBottom, gap: inset.sheetGap },
  grabber: { alignSelf: 'center', width: size.grabber.width, height: size.grabber.height, borderRadius: size.grabber.radius,
    backgroundColor: color.line },
});
