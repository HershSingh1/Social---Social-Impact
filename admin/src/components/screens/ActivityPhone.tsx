import { activityRow, activitySections, EMPTY_COPY, type ActivityRow } from '../../lib/homeActivity';
import type { ActivityData } from '../../lib/homeActivityTypes';
import type { ActivityFilter } from '../../api';
import { initials } from '../../lib/screens';
import { PhoneFrame, Segmented } from '../phone';
import { HaIcon } from './HaIcon';
import '../../styles/home-activity.css';

// Drawn to Figma "6.1 Activity" (4223:6160) for All, "Activity → Invites" (4198:3841), "Activity → Reminders" (4198:4042)
// and "Empty · Activity" (4175:1518). Rows are worded by lib/homeActivity.ts, the port of the app's activity/model.ts, and
// grouped New / Earlier as the app and Figma do. A row the user can no longer open reads "No longer available".

const FILTERS: ActivityFilter[] = ['all', 'invites', 'reminders'];

function Row({ row }: { row: ActivityRow }) {
  return (
    <div className="ph-a-row">
      {row.person
        ? <span className="ph-a-avatar">{initials(row.person)}</span>
        : <span className="ph-h-tile" style={{ width: 40, height: 40, borderRadius: 10 }}><HaIcon name={row.icon} size={20} /></span>}
      <div className="ph-h-rowtext">
        <div className="ph-h-sub">{row.title}</div>
        <div className="ph-h-caption">{row.detail ? `${row.detail} · ${row.age}` : row.age}</div>
      </div>
      {row.action && <span className={`ph-h-btn ${row.action.tone === 'primary' ? 'primary' : ''}`}>{row.action.label}</span>}
    </div>
  );
}

export function ActivityPhone({ data, filter, loadedAt, scale }: { data: ActivityData; filter: ActivityFilter; loadedAt: number; scale?: number }) {
  const rows = data.items.map(i => activityRow(i, loadedAt));
  const sections = activitySections(rows);
  const empty = EMPTY_COPY[filter];
  const unread = rows.filter(r => r.unread).length;
  const unavailable = rows.filter(r => !r.available).length;
  const label = `Preview of the Activity tab, ${filter} segment: ${rows.length === 0 ? empty.title : `${rows.length} ${rows.length === 1 ? 'item' : 'items'}, ${unread} new${unavailable ? `, ${unavailable} no longer available` : ''}`}`;
  return (
    <PhoneFrame scale={scale ?? 0.9} tab="activity" label={label}>
      <div className="ph-h-content ph-a-content">
        <div className="ph-h-secrow">
          <div className="ph-title1">Activity</div>
          <span className="ph-h-bell"><HaIcon name="settings" size={22} /></span>
        </div>
        <Segmented items={['All', 'Invites', 'Reminders']} active={FILTERS.indexOf(filter)} />
        {sections.length === 0 ? (
          <div className="ph-a-empty">
            <span className="ph-h-tile" style={{ width: 56, height: 56, borderRadius: 14 }}><HaIcon name="bell" size={26} /></span>
            <div className="ph-h-title2" style={{ textAlign: 'center' }}>{empty.title}</div>
            <div className="ph-h-callout" style={{ textAlign: 'center' }}>{empty.description}</div>
          </div>
        ) : sections.map(sec => (
          <div key={sec.title} className="ph-h-card act">
            <span className="ph-over">{sec.title}</span>
            {sec.rows.map(r => <Row key={r.id} row={r} />)}
          </div>
        ))}
      </div>
    </PhoneFrame>
  );
}
