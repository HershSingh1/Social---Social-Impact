// Icons are Lucide, as in Figma (Icon/* instances, 24 grid, 2 pt stroke). Screens refer to an icon by its kebab-case
// Lucide name so lists and props can hold it as data; only the icons listed here are bundled.
import {
  Award, Bell, Bookmark, Calendar, Camera, Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleHelp, CircleX, Clock,
  Compass, DollarSign, Ellipsis, House, Heart, Image, List, ListChecks, Lock, Mail, Map as MapIcon, MapPin, Navigation, PenLine, Pencil, Plus, Repeat, Search,
  Settings, Share, Shuffle, SlidersHorizontal, Sparkles, Star, Sun, Tag, Ticket, Upload, User, Users, X, type LucideIcon, type LucideProps,
} from 'lucide-react-native';
import { color as tokens } from './theme';

const icons = {
  award: Award, bell: Bell, bookmark: Bookmark, calendar: Calendar, camera: Camera, check: Check, 'chevron-down': ChevronDown,
  'chevron-left': ChevronLeft, 'chevron-right': ChevronRight, 'chevron-up': ChevronUp, 'circle-help': CircleHelp, 'circle-x': CircleX, clock: Clock,
  compass: Compass, 'dollar-sign': DollarSign, ellipsis: Ellipsis, house: House, heart: Heart, image: Image, list: List, 'list-checks': ListChecks,
  lock: Lock, mail: Mail, map: MapIcon, 'map-pin': MapPin, navigation: Navigation, 'pen-line': PenLine, pencil: Pencil, plus: Plus, repeat: Repeat, search: Search,
  settings: Settings, share: Share, shuffle: Shuffle, 'sliders-horizontal': SlidersHorizontal, sparkles: Sparkles, star: Star, sun: Sun, tag: Tag,
  ticket: Ticket, upload: Upload, user: User, users: Users, x: X,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof icons;

export function Icon({ name, size = 24, color = tokens.text, strokeWidth = 2, ...props }: { name: IconName } & Omit<LucideProps, 'ref'>) {
  const Glyph = icons[name];
  return <Glyph size={size} color={color} strokeWidth={strokeWidth} {...props} />;
}
