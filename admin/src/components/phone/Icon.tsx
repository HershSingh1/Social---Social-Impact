import type { ReactNode } from 'react';

export type IconName =
  | 'pin' | 'search' | 'bookmark' | 'chevron-left' | 'chevron-right' | 'share' | 'calendar' | 'shield' | 'tag'
  | 'home' | 'compass' | 'plus' | 'bell' | 'user' | 'more' | 'check' | 'repeat' | 'star' | 'ticket';

// Stroke icons in the same 1.5 pt outline style as the Figma icon set.
const PATHS: Record<IconName, ReactNode> = {
  pin: <><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  bookmark: <path d="M7 3.5h10v17l-5-4-5 4z" />,
  'chevron-left': <path d="m14.5 6-6 6 6 6" />,
  'chevron-right': <path d="m9.5 6 6 6-6 6" />,
  share: <><path d="M12 15V3.5M8 7l4-4 4 4" /><path d="M5 11v9h14v-9" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  shield: <path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z" />,
  tag: <><path d="M3.5 12.5V4.5h8l9 9-8 8z" /><circle cx="8" cy="9" r="1.2" /></>,
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  bell: <><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z" /><path d="M10 21h4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5" /></>,
  more: <>{[5, 12, 19].map(cx => <circle key={cx} className="ph-dot" cx={cx} cy="12" r="1.4" />)}</>,
  check: <path d="m5.5 12.5 4.5 4.5 8.5-9.5" />,
  repeat: <><path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3" /><path d="M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3" /></>,
  star: <path d="m12 3.5 2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z" />,
  ticket: <><path d="M3.5 8.5a2 2 0 0 0 0 7v2h17v-2a2 2 0 0 1 0-7v-2h-17z" /><path d="M14.5 6.5v11" strokeDasharray="1.5 2.5" /></>,
};

/** `fill` paints the shape (filled stars); strokes are always drawn so the outline icons stay legible. */
export function Icon({ name, size, color = '#2b1119', fill = 'none' }: { name: IconName; size: number; color?: string; fill?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
