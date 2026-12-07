import { useState } from 'react';
import { buildPreview } from '../lib/preview';
import type { ListingForm } from '../lib/listingForm';
import { Icon, InfoRow, PhoneFrame, Tag } from './phone';

type View = 'card' | 'detail';

// Drawn to the Figma frames "4.1 Discover · revised" (4208:5127) and "4.4 Event detail" (4169:333), at the
// frames' own 390 x 844 size and scaled down to fit the column. Tokens come from app/src/ui/theme.ts.
const SCALE = 0.9;

function DiscoverHeader() {
  return <>
    <div className="ph-titlerow">
      <div><div className="ph-title1">Discover</div><div className="ph-loc"><Icon name="pin" size={14} /> Austin, TX</div></div>
    </div>
    <div className="ph-search"><Icon name="search" size={18} /><span>Events, places, interests</span></div>
  </>;
}

export function DiscoverLoading() {
  return <div role="status" aria-label="Loading Discover">
    <PhoneFrame label="Discover loading preview" scale={SCALE} tab="discover">
      <div className="ph-content ph-pad">
        <DiscoverHeader />
        {[0, 1, 2].map(i => <div className="ph-card ph-discover-loading" key={i}>
          <span className="ph-discover-thumb" />
          <span className="ph-discover-lines"><i /><i /><i /><i /></span>
        </div>)}
      </div>
    </PhoneFrame>
  </div>;
}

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
      <PhoneFrame
        label={`Preview of ${p.name} on the ${view === 'card' ? 'Discover' : 'Event detail'} screen`}
        scale={SCALE}
        tab={view === 'card' ? 'discover' : null}
        footer={view === 'detail' ? <div className="ph-footer"><span className="ph-btn">Save</span><span className="ph-btn primary">Plan this</span></div> : undefined}
      >
        {view === 'card' ? (
          <div className="ph-content ph-pad">
            <DiscoverHeader />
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
      </PhoneFrame>
      <p className="hint">Matches Figma 4.1 Discover and 4.4 Event detail. Distance is measured from downtown Austin; in the app it's from the viewer.</p>
    </aside>
  );
}
