import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';

export type TabId = 'home' | 'discover' | 'activity' | 'profile';

const TABS: { id: TabId; icon: IconName; label: string }[] = [
  { id: 'home', icon: 'home', label: 'Home' },
  { id: 'discover', icon: 'compass', label: 'Discover' },
  { id: 'activity', icon: 'bell', label: 'Activity' },
  { id: 'profile', icon: 'user', label: 'Profile' },
];

export function StatusBar() {
  // Signal, Wi-Fi and battery as drawn in Drafts · Claude (for example 4208:4869), in the text colour.
  return (
    <div className="ph-status">
      <span>9:41</span>
      <svg className="ph-indicators" width="68" height="13" viewBox="0 0 68 13" aria-hidden="true" fill="currentColor">
        <rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5.5" width="3" height="6.5" rx="1" />
        <rect x="10" y="3" width="3" height="9" rx="1" /><rect x="15" y="0.5" width="3" height="11.5" rx="1" />
        <path d="M28 2.2c2.6 0 5 1 6.800 2.700l-1.300 1.400A7.200 7.200 0 0 0 28 4.200c-1.900 0-3.700.7-5.100 2.100l-1.400-1.400A10.200 10.200 0 0 1 28 2.200Zm0 4a6 6 0 0 1 4.200 1.700l-1.400 1.400a4 4 0 0 0-5.600 0l-1.400-1.400A6 6 0 0 1 28 6.200Zm0 4a2 2 0 0 1 1.400.6L28 12.200l-1.400-1.400a2 2 0 0 1 1.400-.6Z" />
        <rect x="40.500" y="0.500" width="24" height="12" rx="3.500" fill="none" stroke="currentColor" strokeOpacity=".4" />
        <rect x="42.500" y="2.500" width="20" height="8" rx="2" /><rect x="66" y="4.500" width="1.500" height="4" rx=".75" opacity=".5" />
      </svg>
    </div>
  );
}

/** The app's bottom tab bar with the create button in the middle; `active` is the highlighted tab. */
export function TabBar({ active }: { active: TabId }) {
  return (
    <div className="ph-tabbar">
      {TABS.slice(0, 2).map(t => <TabItem key={t.id} {...t} on={t.id === active} />)}
      <span className="ph-create"><Icon name="plus" size={22} color="#fff" /></span>
      {TABS.slice(2).map(t => <TabItem key={t.id} {...t} on={t.id === active} />)}
    </div>
  );
}

function TabItem({ icon, label, on }: { icon: IconName; label: string; on: boolean }) {
  return <span className={`ph-tab ${on ? 'on' : ''}`}><Icon name={icon} size={24} /><span>{label}</span></span>;
}

export function HomeIndicator() {
  return <div className="ph-home"><span /></div>;
}

/**
 * The 390 x 844 iPhone frame the Figma screens are drawn on, scaled down to fit its column.
 * It is a picture, so it is one role="img" with a description; nothing inside it takes focus.
 * `footer` sits above the tab bar (Event detail's Save / Plan this), `overlay` covers the whole frame (sheets).
 */
export function PhoneFrame({ label, scale = 0.9, tab = null, footer, overlay, children }: {
  label: string; scale?: number; tab?: TabId | null; footer?: ReactNode; overlay?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="phone-wrap" style={{ width: 390 * scale, height: 844 * scale }}>
      <div className="phone" style={{ transform: `scale(${scale})` }} role="img" aria-label={label}>
        <StatusBar />
        {children}
        {footer}
        {tab && <TabBar active={tab} />}
        <HomeIndicator />
        {overlay}
      </div>
    </div>
  );
}
