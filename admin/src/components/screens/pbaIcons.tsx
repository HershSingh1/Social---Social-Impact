import type { ReactNode } from 'react';

// Icons the Profile, Bucket list and Album drawings need on top of components/phone/Icon.tsx. Same 1.6 pt outline style.
export type PbaIconName = 'award' | 'settings' | 'chevron-down' | 'close' | 'image' | 'flag' | 'note' | 'bookmark';

const PATHS: Record<PbaIconName, ReactNode> = {
  award: <><circle cx="12" cy="8.5" r="5.5" /><path d="m8.8 13.2-1.3 7.8 4.5-2.4 4.5 2.4-1.3-7.8" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" /></>,
  'chevron-down': <path d="m6 9.5 6 6 6-6" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  image: <><rect x="3.5" y="4.5" width="17" height="15" rx="2.5" /><circle cx="9" cy="10" r="1.6" /><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5" /></>,
  flag: <path d="M5 21V4m0 1h12l-2 4 2 4H5" />,
  note: <><path d="M5 4.5h14v11l-4.5 4.5H5z" /><path d="M14.5 20v-4.5H19M8.5 9h7M8.5 12.5h4" /></>,
  bookmark: <path d="M7 3.5h10v17l-5-4-5 4z" />,
};

export function PbaIcon({ name, size, color = '#2b1119', fill = 'none' }: { name: PbaIconName; size: number; color?: string; fill?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
