import type { Row } from '../../api';
import { rows, s } from '../../lib/json';
import { memberLabel, planWhen } from '../../lib/screens';
import { Icon, NavBar, Overline, PhoneFrame, Segmented } from '../phone';

// Drawn to the Figma frame "2.4 Group Hub" (4223:5309), Plans segment. The hub's round-progress card, recurring
// toggle and rating prompt need data admin_get_group doesn't return, so they are not drawn.

function PlanCard({ plan }: { plan: Row }) {
  const title = s(plan, 'experience_name');
  return (
    <div className="ph-card flush">
      <div className="ph-plan">
        <div className="ph-plan-text"><div className="ph-body">{title}</div>
          <div className="ph-caption">{planWhen(s(plan, 'start_at'), s(plan, 'end_at'), s(plan, 'time_zone'))}</div></div>
        <Icon name="chevron-right" size={18} />
      </div>
    </div>
  );
}

export function GroupPhone({ group, upcoming, failed = false, scale }: { group: Row; upcoming: Row[]; failed?: boolean; scale?: number }) {
  const members = rows(group.members);
  const name = s(group, 'name') || 'Group';
  const archived = !!s(group, 'archived_at');
  const subtitle = archived ? `${memberLabel(members)} · Archived` : memberLabel(members);
  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      tab="home"
      label={`Preview of the group hub for ${name}: ${subtitle}, ${upcoming.length} upcoming plans`}
    >
      <NavBar title={name} subtitle={subtitle} />
      <div className="ph-content ph-pad" style={{ paddingTop: 8, gap: 14 }}>
        <Segmented items={['Plans', 'Ideas', 'Memories']} active={0} />
        {failed ? <div className="ph-empty" style={{ marginTop: 40, textAlign: 'center' }}>
          <div className="ph-headline">Couldn’t load plans</div>
          <p>Check your connection and try again.</p>
          <span className="ph-btn">Try again</span>
        </div> : <>
          <Overline>Upcoming</Overline>
          {upcoming.length ? upcoming.map(plan => <PlanCard key={s(plan, 'id')} plan={plan} />) :
            <div className="ph-empty">No upcoming plans you’re invited to.</div>}
        </>}
      </div>
    </PhoneFrame>
  );
}
