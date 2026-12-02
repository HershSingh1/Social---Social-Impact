import { useState } from 'react';
import { buildPreview } from '../lib/preview';
import type { ListingForm } from '../lib/listingForm';

type View = 'card' | 'detail';

/** What the listing will look like in the Figo app, drawn from the unsaved form so edits show as you type. */
export function AppPreview({ form }: { form: ListingForm }) {
  const [view, setView] = useState<View>('card');
  const [imageFailed, setImageFailed] = useState<string | null>(null);
  const p = buildPreview(form);
  const showImage = p.imageUrl && imageFailed !== p.imageUrl;

  return (
    <aside className="appprev" aria-label="Preview of this listing in the app">
      <div className="appprev-head">
        <h2>In the app</h2>
        <div className="tabs compact" role="group" aria-label="Preview screen">
          <button type="button" className={view === 'card' ? 'on' : ''} aria-pressed={view === 'card'} onClick={() => setView('card')}>Discover card</button>
          <button type="button" className={view === 'detail' ? 'on' : ''} aria-pressed={view === 'detail'} onClick={() => setView('detail')}>Detail</button>
        </div>
      </div>
      <div className="phone">
        {view === 'card' ? (
          <div className="phone-body list">
            <div className="m-card">
              {showImage && <img className="m-thumb" src={p.imageUrl!} alt="" onError={() => setImageFailed(p.imageUrl)} />}
              <div className="m-summary">
                <span className="m-overline">{p.overline}</span>
                <span className="m-headline">{p.name}</span>
                <span className="m-caption">{p.meta}</span>
                {p.booking && <span className="m-tag outline">Booking required</span>}
              </div>
            </div>
          </div>
        ) : (
          <div className="phone-body detail">
            <div className="m-hero">
              {showImage
                ? <img src={p.imageUrl!} alt="" onError={() => setImageFailed(p.imageUrl)} />
                : <div className="m-hero-empty">{p.category}</div>}
            </div>
            <div className="m-body">
              <div className="m-tags"><span className="m-tag">{p.category}</span><span className="m-tag outline">{p.priceTag}</span></div>
              <h3 className="m-title">{p.name}</h3>
              <Info icon="◷" title={p.timingTitle} detail={p.timingDetail} />
              {p.sessions.length > 0 && <div className="m-tags">{p.sessions.map(s => <span className="m-tag" key={s}>{s}</span>)}</div>}
              <Info icon="⌖" title={p.locationTitle} detail={p.locationDetail} />
              <Info icon="$" title={p.priceRow} detail={p.durationLine} />
              <div className="m-box"><strong>About</strong><span>{p.about}</span></div>
              {p.bookingNote && <div className="m-box"><strong>Booking</strong><span>{p.bookingNote}</span></div>}
              <div className="m-box"><strong>Source</strong><span>{p.provider}</span><small>{p.checked}</small></div>
            </div>
            <div className="m-footer"><span className="m-btn">Save</span><span className="m-btn primary">Plan this</span></div>
          </div>
        )}
      </div>
      <p className="hint">Wording follows the app. Distance is measured from downtown Austin; in the app it's from the viewer.</p>
    </aside>
  );
}

function Info({ icon, title, detail }: { icon: string; title: string; detail: string }) {
  return (
    <div className="m-info">
      <span className="m-icon" aria-hidden="true">{icon}</span>
      <div><div className="m-info-title">{title}</div><div className="m-caption">{detail}</div></div>
    </div>
  );
}
