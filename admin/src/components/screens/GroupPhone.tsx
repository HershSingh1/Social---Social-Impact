import type { Row } from '../../api';
import { rows, s } from '../../lib/json';
import { hubSections, memberLabel, type HubPlan } from '../../lib/screens';
import { Icon, NavBar, Overline, PhoneFrame, Segmented } from '../phone';

// Drawn to the Figma frame "2.4 Group Hub" (4223:5309), Plans segment. The hub's round-progress card, recurring
// toggle and rating prompt need data admin_get_group doesn't return, so they are not drawn.

function PlanCard({ plan }: { plan: HubPlan }) {
  return (
    <div className="ph-card flush">
      <div className="ph-plan">
        <span className="ph-plan-thumb" aria-hidden="true">{(plan.title[0] ?? '?').toUpperCase()}</span>
        <div className="ph-plan-text"><div className="ph-body">{plan.title}</div><div className="ph-caption">{plan.caption}</div></div>
        <Icon name="chevron-right" size={18} />
      </div>
    </div>
  );
}

function PlanList({ title, plans }: { title: string; plans: HubPlan[] }) {
  if (plans.length === 0) return null;
  return <div className="ph-stack"><Overline>{title}</Overline>{plans.map(p => <PlanCard key={p.id} plan={p} />)}</div>;
}

export function GroupPhone({ group, scale }: { group: Row; scale?: number }) {
  const members = rows(group.members);
  const name = s(group, 'name') || 'Group';
  const archived = !!s(group, 'archived_at');
  const hub = hubSections(rows(group.recent_plans));
  const empty = hub.upcoming.length + hub.cancelled.length + hub.past.length === 0;
  const subtitle = archived ? `${memberLabel(members)} · Archived` : memberLabel(members);
  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      tab="home"
      label={`Preview of the group hub for ${name}: ${subtitle}, ${hub.upcoming.length} upcoming and ${hub.past.length} past plans`}
    >
      <NavBar title={name} subtitle={subtitle} />
      <div className="ph-content ph-pad" style={{ paddingTop: 8, gap: 14 }}>
        <Segmented items={['Plans', 'Ideas', 'Memories']} active={0} />
        {empty && <div className="ph-empty">No plans yet.</div>}
        <PlanList title="Upcoming" plans={hub.upcoming} />
        <PlanList title="Cancelled" plans={hub.cancelled} />
        <PlanList title="Past plans" plans={hub.past} />
      </div>
    </PhoneFrame>
  );
}
