import { useState } from 'react';
import { goingLabel, greeting, groupStateLine, needsDetail, needsTitle, shortWhen, todayLine } from '../../lib/homeActivity';
import type { Face, HomeData, HomeGroup, HomeNeedsInput, HomeUpNext } from '../../lib/homeActivityTypes';
import { initials } from '../../lib/screens';
import { PhoneFrame } from '../phone';
import { HaIcon, type HaIconName } from './HaIcon';
import '../../styles/home-activity.css';

// Drawn to the Figma frame "2.1 Home · revised" (4208:4869). The "Couldn't refresh" banner is "Error · Home (kept content)"
// (4175:1742), drawn when a refresh failed and the earlier data is still on screen. Two lines are the app's, not
// Figma's, and are marked in HomeScreen.tsx of the app: "All plans" beside UP NEXT and "Manage groups" under the groups.
// Left out: "Add your availability" (the app does not draw round progress on Home yet) and the Up next "View plan" button,
// which the Figma card does not have.

function Avatars({ people }: { people: Face[] }) {
  return (
    <span className="ph-h-avs">
      {people.slice(0, 4).map((p, i) => <span key={p.user_id} className={`ph-h-av ${i % 2 ? 'amber' : 'rose'}`}>{initials(p.display_name).slice(0, 1)}</span>)}
    </span>
  );
}

function Tile({ icon, size = 40, radius = 10, glyph = 20 }: { icon: HaIconName; size?: number; radius?: number; glyph?: number }) {
  return <span className="ph-h-tile" style={{ width: size, height: size, borderRadius: radius }}><HaIcon name={icon} size={glyph} /></span>;
}

function UpNextCard({ plan }: { plan: HomeUpNext }) {
  const [failed, setFailed] = useState<string | null>(null);
  const img = plan.image_url && failed !== plan.image_url ? plan.image_url : null;
  return (
    <div className="ph-h-card up">
      <div className="ph-h-photo">
        {img ? <img src={img} alt="" onError={() => setFailed(img)} /> : <HaIcon name="image" size={22} color="#8a4b05" />}
      </div>
      <div className="ph-h-uptext">
        <span className="ph-tag primary">Confirmed</span>
        <div className="ph-h-title2">{plan.experience_name}</div>
        <div className="ph-h-callout">{shortWhen(plan.start_at, plan.time_zone)} · {plan.group_name}</div>
      </div>
      <div className="ph-h-upfoot">
        {plan.going.length > 0 && <Avatars people={plan.going} />}
        <span className="ph-h-caption">{goingLabel(plan.going_count)}</span>
      </div>
    </div>
  );
}

function NeedsRow({ item, now, divider }: { item: HomeNeedsInput; now: number; divider: boolean }) {
  return (
    <div className={`ph-h-row ${divider ? 'div' : ''}`}>
      <Tile icon={item.kind === 'vote' ? 'list-checks' : 'calendar'} />
      <div className="ph-h-rowtext">
        <div className="ph-h-body">{needsTitle(item)}</div>
        <div className="ph-h-caption">{needsDetail(item, now)}</div>
      </div>
      <span className={`ph-h-btn ${item.kind === 'vote' ? 'primary' : ''}`}>{item.action}</span>
    </div>
  );
}

function GroupRow({ group, now }: { group: HomeGroup; now: number }) {
  return (
    <div className="ph-h-row group">
      <Tile icon="users" size={44} radius={12} />
      <div className="ph-h-rowtext">
        <div className="ph-h-body">{group.name}</div>
        <div className="ph-h-caption">{groupStateLine(group, now)}</div>
      </div>
      <HaIcon name="chevron-right" size={18} color="#6b4e58" />
    </div>
  );
}

export function HomePhone({ data, refreshError = false, scale }: { data: HomeData; refreshError?: boolean; scale?: number }) {
  const now = new Date(data.generated_at).getTime();
  const needs = data.needs_input;
  const name = data.display_name?.trim() || 'this user';
  const label = `Preview of Home for ${name}: ${data.up_next ? `up next is ${data.up_next.experience_name} with ${data.up_next.group_name}` : 'no plan coming up'}, `
    + `${needs.length} waiting on them, ${data.groups.length} ${data.groups.length === 1 ? 'group' : 'groups'}${refreshError ? ', and a notice that the last refresh failed' : ''}`;
  return (
    <PhoneFrame scale={scale ?? 0.9} tab="home" label={label}>
      <div className="ph-h-content">
        <div className="ph-h-head">
          <div className="ph-h-headtext">
            <div className="ph-h-date">{todayLine(data.generated_at)}</div>
            <div className="ph-title1">{greeting(data.display_name)}</div>
          </div>
          <span className="ph-h-bell"><HaIcon name="bell" size={24} />{needs.length > 0 && <span className="ph-h-belldot" />}</span>
        </div>

        {refreshError && (
          <div className="ph-h-notice">
            <Tile icon="help" size={36} radius={9} glyph={18} />
            <div className="ph-h-rowtext"><div className="ph-h-sub">Couldn{'’'}t refresh</div><div className="ph-h-caption">Showing what was here before.</div></div>
            <span className="ph-h-btn outline">Try again</span>
          </div>
        )}

        <div className="ph-h-section" style={{ gap: 10 }}>
          <div className="ph-h-secrow tight"><span className="ph-over">Up next</span><span className="ph-h-textbtn">All plans</span></div>
          {data.up_next ? <UpNextCard plan={data.up_next} /> : (
            <div className="ph-h-card empty">
              <div className="ph-h-title2">No plan coming up</div>
              <div className="ph-h-callout">When your group confirms a plan you said Going to, it shows up here.</div>
              <span className="ph-h-btn outline" style={{ alignSelf: 'flex-start' }}>Find something to do</span>
            </div>
          )}
        </div>

        <div className="ph-h-section" style={{ gap: 6 }}>
          <div className="ph-h-secrow"><span className="ph-h-title2">Needs your input</span><span className="ph-h-sub2">{needs.length}</span></div>
          <div className="ph-h-card list">
            {needs.length === 0
              ? <div className="ph-h-callout" style={{ padding: '12px 0' }}>You{'’'}re all caught up. Nothing is waiting on you.</div>
              : needs.map((item, i) => <NeedsRow key={item.key} item={item} now={now} divider={i > 0} />)}
          </div>
        </div>

        <div className="ph-h-card groups">
          <div className="ph-h-secrow"><span className="ph-h-title2">Your groups</span><span className="ph-h-plus"><HaIcon name="plus" size={18} color="#fff" /></span></div>
          {data.groups.length === 0 ? (
            <div className="ph-h-rowtext" style={{ padding: '10px 0' }}>
              <div className="ph-h-body">No groups yet</div>
              <div className="ph-h-callout">Create a group, or join one with a code from a friend.</div>
            </div>
          ) : data.groups.map(g => <GroupRow key={g.id} group={g} now={now} />)}
          <span className="ph-h-textbtn left">Join with code</span>
          {data.groups.length > 0 && <span className="ph-h-textbtn left">Manage groups</span>}
        </div>
      </div>
    </PhoneFrame>
  );
}
