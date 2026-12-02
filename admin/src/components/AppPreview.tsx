import { useState, type ReactNode } from 'react';
import { buildPreview } from '../lib/preview';
import type { ListingForm } from '../lib/listingForm';

type View = 'card' | 'detail';

// Drawn to the Figma frames "4.1 Discover · revised" (4208:5127) and "4.4 Event detail" (4169:333), at the
// frames' own 390 x 844 size and scaled down to fit the column. Tokens come from app/src/ui/theme.ts.
const SCALE = 0.9;

/** What the listing will look like in the Figo app, drawn from the unsaved form so edits show as you type. */
export function AppPreview({ form }: { form: ListingForm }) {
  const [view, setView] = useState<View>('card');
  const [failed, setFailed] = useState<string | null>(null);
  const p = buildPreview(form);
  const img = p.imageUrl && failed !== p.imageUrl ? p.imageUrl : null;
  const onError = () => setFailed(p.imageUrl);

  return (
    <aside className="appprev" aria-label="Preview of this listing in the app">
      <div className="appprev-head">
        <h2>In the app</h2>
        <div className="tabs compact" role="group" aria-label="Preview screen">
          <button type="button" className={view === 'card' ? 'on' : ''} aria-pressed={view === 'card'} onClick={() => setView('card')}>Discover</button>
          <button type="button" className={view === 'detail' ? 'on' : ''} aria-pressed={view === 'detail'} onClick={() => setView('detail')}>Event detail</button>
        </div>
      </div>
      <div className="phone-wrap" style={{ width: 390 * SCALE, height: 844 * SCALE }}>
        <div className="phone" style={{ transform: `scale(${SCALE})` }} role="img" aria-label={`Preview of ${p.name} on the ${view === 'card' ? 'Discover' : 'Event detail'} screen`}>
          <StatusBar />
          {view === 'card' ? (
            <div className="ph-content ph-pad">
              <div className="ph-titlerow">
                <div><div className="ph-title1">Discover</div><div className="ph-loc"><Icon name="pin" size={14} /> Austin, TX</div></div>
              </div>
              <div className="ph-search"><Icon name="search" size={18} /><span>Events, places, interests</span></div>
              <div className="ph-section">Picked for you</div>
              <div className="ph-row">
                <div className="ph-thumb">{img ? <img src={img} alt="" onError={onError} /> : <span>{p.category}</span>}</div>
                <div className="ph-rowtext">
                  <div className="ph-overline">{p.overline}</div>
                  <div className="ph-headline">{p.name}</div>
                  <div className="ph-caption">{p.meta}</div>
                  {p.booking && <div className="ph-tags"><Tag tone="outline">Booking required</Tag></div>}
                </div>
                <Icon name="bookmark" size={20} />
              </div>
            </div>
          ) : (
            <div className="ph-content">
              <div className="ph-hero">
                {img ? <img src={img} alt="" onError={onError} /> : <div className="ph-hero-empty">{p.category}</div>}
                <span className="ph-circle" style={{ left: 16 }}><Icon name="chevron-left" size={20} /></span>
                <span className="ph-circle" style={{ left: 286 }}><Icon name="share" size={20} /></span>
                <span className="ph-circle" style={{ left: 334 }}><Icon name="bookmark" size={20} /></span>
              </div>
              <div className="ph-detail">
                <div className="ph-tags"><Tag tone="green">{p.category}</Tag><Tag tone="orange">{p.priceTag}</Tag></div>
                <div className="ph-title1">{p.name}</div>
                <div>
                  <InfoRow icon="calendar" title={p.timingTitle} detail={p.timingDetail} />
                  {p.sessions.length > 0 && <div className="ph-tags" style={{ padding: '4px 0 6px' }}>{p.sessions.map(s => <Tag key={s} tone="outline">{s}</Tag>)}</div>}
                  <InfoRow icon="pin" title={p.locationTitle} detail={p.locationDetail} />
                  <InfoRow icon="shield" title={p.provider} detail={p.checked} />
                  <InfoRow icon="tag" title={p.priceRow} detail={p.durationLine} />
                </div>
                <div className="ph-about"><div className="ph-headline">About</div><div className="ph-callout">{p.about}</div></div>
                {p.bookingNote && <div className="ph-card"><div className="ph-headline">Booking</div><div className="ph-callout">{p.bookingNote}</div></div>}
              </div>
            </div>
          )}
          {view === 'detail' && (
            <div className="ph-footer"><span className="ph-btn">Save</span><span className="ph-btn primary">Plan this</span></div>
          )}
          {view === 'card' && <TabBar />}
          <div className="ph-home"><span /></div>
        </div>
      </div>
      <p className="hint">Matches Figma 4.1 Discover and 4.4 Event detail. Distance is measured from downtown Austin; in the app it's from the viewer.</p>
    </aside>
  );
}

function StatusBar() {
  return <div className="ph-status"><span>9:41</span><span className="ph-indicators" aria-hidden="true" /></div>;
}

function Tag({ tone, children }: { tone: 'green' | 'orange' | 'outline'; children: ReactNode }) {
  return <span className={`ph-tag ${tone}`}>{children}</span>;
}

function InfoRow({ icon, title, detail }: { icon: IconName; title: string; detail: string }) {
  return (
    <div className="ph-info">
      <span className="ph-tile"><Icon name={icon} size={18} /></span>
      <div className="ph-infotext"><div className="ph-subhead">{title}</div><div className="ph-caption2">{detail}</div></div>
    </div>
  );
}

function TabBar() {
  const tabs: [IconName, string, boolean][] = [['home', 'Home', false], ['compass', 'Discover', true], ['plus', '', false], ['bell', 'Activity', false], ['user', 'Profile', false]];
  return (
    <div className="ph-tabbar">
      {tabs.map(([icon, label, on]) => icon === 'plus'
        ? <span key={icon} className="ph-create"><Icon name="plus" size={22} color="#fff" /></span>
        : <span key={icon} className={`ph-tab ${on ? 'on' : ''}`}><Icon name={icon} size={24} /><span>{label}</span></span>)}
    </div>
  );
}

type IconName = 'pin' | 'search' | 'bookmark' | 'chevron-left' | 'share' | 'calendar' | 'shield' | 'tag' | 'home' | 'compass' | 'plus' | 'bell' | 'user';

// Stroke icons in the same 1.5 pt outline style as the Figma icon set.
const PATHS: Record<IconName, ReactNode> = {
  pin: <><path d="M12 21s7-6.2 7-11.5A7 7 0 0 0 5 9.5C5 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
  bookmark: <path d="M7 3.5h10v17l-5-4-5 4z" />,
  'chevron-left': <path d="m14.5 6-6 6 6 6" />,
  share: <><path d="M12 15V3.5M8 7l4-4 4 4" /><path d="M5 11v9h14v-9" /></>,
  calendar: <><rect x="4" y="5" width="16" height="15" rx="2" /><path d="M4 10h16M8.5 3v4M15.5 3v4" /></>,
  shield: <path d="M12 3l7 3v5.5c0 4.5-3 8-7 9.5-4-1.5-7-5-7-9.5V6z" />,
  tag: <><path d="M3.5 12.5V4.5h8l9 9-8 8z" /><circle cx="8" cy="9" r="1.2" /></>,
  home: <path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z" />,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></>,
  plus: <path d="M12 5v14M5 12h14" />,
  bell: <><path d="M6 17V11a6 6 0 0 1 12 0v6l1.5 2h-15z" /><path d="M10 21h4" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4.5 20.5c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5" /></>,
};

function Icon({ name, size, color = '#2b1119' }: { name: IconName; size: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {PATHS[name]}
    </svg>
  );
}
