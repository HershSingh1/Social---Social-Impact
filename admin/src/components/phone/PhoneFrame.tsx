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
  return <div className="ph-status"><span>9:41</span><span className="ph-indicators" aria-hidden="true" /></div>;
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
