import { useState } from 'react';
import type { Experience } from '../../api';
import { rec, rows, s } from '../../lib/json';
import { initials, planTag, planWhen, rsvpSections, rsvpSummary, ticketPrice, viewerChoice } from '../../lib/screens';
import { Avatar, Icon, InfoRow, Overline, PhoneFrame, Segmented, Tag } from '../phone';
import type { Row } from '../../api';

// Drawn to the Figma frame "Plan -> who's going" (4193:3675): the plan screen under the "Who's going" sheet.
// `sheet` off draws the plan screen alone, as it looks before the roster is opened.

export function PlanPhone({ plan, experience, viewerId, sheet, scale }: {
  plan: Row; experience: Experience | null; viewerId: string; sheet: boolean; scale?: number;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const rev = rec(plan.revision);
  const rsvps = rows(plan.rsvps);
  const name = s(plan, 'experience_name') || 'Untitled plan';
  const state = s(plan, 'state');
  const tag = planTag(state);
  const img = experience?.image_url && failed !== experience.image_url ? experience.image_url : null;
  const price = rev.booking_required === true ? ticketPrice(rev.price_snapshot) : null;
  const locationTitle = s(rev, 'meeting_point');
  const locationDetail = [experience?.address, experience?.area, experience?.address && 'Directions'].filter(Boolean).join(' · ');
  const choice = viewerChoice(rsvps, viewerId);
  const sections = rsvpSections(rsvps, viewerId);
  const going = sections.find(x => x.key === 'going')?.people ?? [];
  const round = plan.is_round === true;
  const answers = round ? ['Yes', 'Maybe', 'No'] : ['Going', 'Can’t go'];
  const answer = round ? choice : choice === 'Yes' ? 'Going' : choice === 'No' ? 'Can’t go' : '';
  const organizer = viewerId === s(plan, 'organizer_id');
  const now = Date.now();
  const ended = state === 'sent' && Date.parse(s(rev, 'end_at')) <= now;
  const canAnswer = state === 'sent' && Date.parse(s(rev, 'start_at')) > now &&
    rsvps.some(row => s(row, 'user_id') === viewerId && !row.removed_at);
  const ticket = experience?.booking_url;


  return (
    <PhoneFrame
      scale={scale ?? 0.9}
      label={`Preview of the plan ${name} for ${s(plan, 'group_name') || 'its group'}, ${tag.label.toLowerCase()}, with ${rsvpSummary(rsvps)}${sheet ? ', and the Who’s going list open' : ''}`}
      overlay={sheet ? (
        <>
          <div className="ph-scrim" />
          <div className="ph-sheet">
            <span className="ph-grab" />
            <div className="ph-sheet-title">Who{'’'}s going</div>
            {sections.length === 0 && <div className="ph-caption">No one has been invited yet.</div>}
            {sections.map(sec => (
              <div key={sec.key} style={{ display: 'contents' }}>
                <Overline>{sec.label} · {sec.people.length}</Overline>
                {sec.people.map(p => <div key={p.id} className="ph-person"><Avatar initials={p.initials} />{p.name}{p.you ? ' (you)' : ''}</div>)}
              </div>
            ))}
          </div>
        </>
      ) : undefined}
    >
      <div className="ph-content">
        <div className="ph-hero">
          {img ? <img src={img} alt="" onError={() => setFailed(img)} /> : <div className="ph-hero-empty" />}
          <span className="ph-circle" style={{ left: 16 }}><Icon name="chevron-left" size={20} /></span>
          <span className="ph-circle" style={{ left: 334 }}><Icon name="share" size={20} /></span>
        </div>
        <div className="ph-detail">
          <div className="ph-stack" style={{ gap: 6, alignItems: 'flex-start' }}>
            {(round || state === 'cancelled' || ended) && <Tag tone={tag.tone}>{round && state === 'sent' ? 'Confirmed by group vote' : ended ? 'Ended' : tag.label}</Tag>}
            <div className="ph-title1">{name}</div>
            {state === 'cancelled' && s(plan, 'cancel_reason') && <div className="ph-callout">Cancelled: {s(plan, 'cancel_reason')}</div>}
          </div>
          <div>
            <InfoRow icon="calendar" title={planWhen(s(rev, 'start_at'), s(rev, 'end_at'), s(rev, 'time_zone') || 'America/Chicago')} />
            <InfoRow icon="pin" title={locationTitle} detail={locationDetail} />
            {(round || rev.booking_required === true) && <InfoRow icon="ticket"
              title={[ticket ? 'Get tickets' : 'Tickets', price].filter(Boolean).join(' · ')}
              detail={ticket ? undefined : experience?.provider_name ? `Book with ${experience.provider_name}` : 'No ticket link for this one'}
              chevron={Boolean(ticket)} />}
          </div>
          {round && <div className="ph-about"><div className="ph-headline">About</div><div className="ph-callout">{experience?.description?.trim() || 'Details from the listing aren’t available.'}</div></div>}
          {canAnswer && <div className="ph-stack">
            <Overline>Are you going?</Overline>
            {organizer && !round ? <div className="ph-caption">You’re organizing, so you’re going.</div> :
              <Segmented items={answers} active={answers.indexOf(answer || '')} disabled={organizer ? answers.slice(1) : undefined} />}
          </div>}
          <div className="ph-card">
            <div className="ph-who-row">
              <div className="ph-who">
                <div className="ph-who" style={{ gap: 0 }}>
                  {going.slice(0, 4).map((p, i) => <Avatar key={p.id} initials={initials(p.name)} tone={i % 2 ? 'amber' : 'rose'} />)}
                </div>
                <span className="ph-caption">{rsvpSummary(rsvps)}</span>
              </div>
              <Icon name="chevron-right" size={18} />
            </div>
          </div>
          {round && <div className="ph-stack"><Overline>Reviews</Overline><div className="ph-reviews-card">No reviews yet.</div></div>}
        </div>
      </div>
    </PhoneFrame>
  );
}
