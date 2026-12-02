import { useState } from 'react';
import type { Experience, PublicReview } from '../../api';
import { rec, rows, s } from '../../lib/json';
import { initials, planTag, planWhen, rsvpSections, rsvpSummary, reviewSummary, ticketPrice, viewerChoice } from '../../lib/screens';
import { Avatar, Icon, InfoRow, Overline, PhoneFrame, Segmented, Tag } from '../phone';
import type { Row } from '../../api';

// Drawn to the Figma frame "Plan -> who's going" (4193:3675): the plan screen under the "Who's going" sheet.
// `sheet` off draws the plan screen alone, as it looks before the roster is opened.

function Stars({ count }: { count: number }) {
  return (
    <span className="ph-stars" aria-hidden="true">
      {[0, 1, 2, 3, 4].map(i => <span key={i} style={{ opacity: i < count ? 1 : 0.3, display: 'inline-flex' }}><Icon name="star" size={12} color="#431d2d" fill="#431d2d" /></span>)}
    </span>
  );
}

export function PlanPhone({ plan, experience, reviews, viewerId, sheet, scale }: {
  plan: Row; experience: Experience | null; reviews: PublicReview[]; viewerId: string; sheet: boolean; scale?: number;
}) {
  const [failed, setFailed] = useState<string | null>(null);
  const rev = rec(plan.revision);
  const rsvps = rows(plan.rsvps);
  const name = s(plan, 'experience_name') || 'Untitled plan';
  const state = s(plan, 'state');
  const tag = planTag(state);
  const img = experience?.image_url && failed !== experience.image_url ? experience.image_url : null;
  const price = rev.booking_required === true ? ticketPrice(rev.price_snapshot) : null;
  const locationTitle = s(rev, 'meeting_point') || experience?.area || experience?.provider_name || 'Location not set';
  const locationDetail = [experience?.address, 'Directions'].filter(Boolean).join(' · ');
  const choice = viewerChoice(rsvps, viewerId);
  const sections = rsvpSections(rsvps, viewerId);
  const going = sections.find(x => x.key === 'going')?.people ?? [];
  const visible = reviews.slice(0, 2);
  const summary = reviewSummary(reviews.map(r => r.stars));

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
          {img ? <img src={img} alt="" onError={() => setFailed(img)} /> : <div className="ph-hero-empty">{experience?.category ?? name}</div>}
          <span className="ph-circle" style={{ left: 16 }}><Icon name="chevron-left" size={20} /></span>
          <span className="ph-circle" style={{ left: 334 }}><Icon name="share" size={20} /></span>
        </div>
        <div className="ph-detail">
          <div className="ph-stack" style={{ gap: 6, alignItems: 'flex-start' }}>
            <Tag tone={tag.tone}>{tag.label}</Tag>
            <div className="ph-title1">{name}</div>
            {state === 'cancelled' && s(plan, 'cancel_reason') && <div className="ph-callout">Cancelled: {s(plan, 'cancel_reason')}</div>}
          </div>
          <div>
            <InfoRow icon="calendar" title={planWhen(s(rev, 'start_at'), s(rev, 'end_at'), s(rev, 'time_zone') || 'America/Chicago')} />
            <InfoRow icon="pin" title={locationTitle} detail={locationDetail} />
            {rev.booking_required === true && <InfoRow icon="ticket" title={price ? `Get tickets · ${price}` : 'Get tickets'} chevron />}
          </div>
          {experience?.description && <div className="ph-about"><div className="ph-headline">About</div><div className="ph-callout">{experience.description}</div></div>}
          <div className="ph-stack">
            <Overline>Are you going?</Overline>
            <Segmented items={['Yes', 'Maybe', 'No']} active={choice ? ['Yes', 'Maybe', 'No'].indexOf(choice) : -1} />
          </div>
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
          {visible.length > 0 && (
            <div className="ph-stack">
              <div className="ph-who-row"><Overline>Reviews · last 4 weeks</Overline><span className="ph-caption" style={{ fontWeight: 600, color: 'var(--text)' }}>{summary}</span></div>
              <div className="ph-reviews-card">
                {visible.map(r => (
                  <div key={r.id} className="ph-review">
                    <Avatar initials={initials(r.author ?? 'Anonymous')} />
                    <div className="ph-infotext"><div className="ph-subhead">{r.author ?? 'Anonymous'}</div>{r.comment && <div className="ph-caption2">{'“'}{r.comment}{'”'}</div>}</div>
                    <Stars count={r.stars} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </PhoneFrame>
  );
}
