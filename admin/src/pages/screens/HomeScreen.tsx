import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { screensApi } from '../../api';
import { HomePhone } from '../../components/screens/HomePhone';
import { Badge, DataState } from '../../components/ui';
import { formatWhen, groupChip, groupStateLine, needsDetail, needsTitle, shortWhen, viewerStatusLabel } from '../../lib/homeActivity';
import type { HomeData } from '../../lib/homeActivityTypes';
import { when } from '../../lib/json';
import { screenHref, withParams } from '../../lib/screens';
import { Prompt, SubjectBar, useUserLabel, type ScreenProps } from './shared';
import '../../styles/home-activity.css';

/** Home tab, Figma 2.1 Home · revised (4208:4869) with the kept-content error (4175:1742). Data from admin_screen_home. */
export function HomeScreen({ params }: ScreenProps) {
  const userId = params.as;
  const who = useUserLabel(userId);
  // The key names the user, so switching "view as" never shows the last person's Home under the new name.
  const query = useQuery({ queryKey: ['screen', 'home', userId], queryFn: () => screensApi.home({ user_id: userId }), enabled: !!userId });
  return (
    <>
      <section className="studio-col" aria-label="Home preview">
        {!userId ? <Prompt title="Choose a user to view as">Home shows one person{'’'}s data. Pick someone under {'“'}View as{'”'} on the left.</Prompt> : (
          <div className="studio-stage">
            <SubjectBar kind="Viewing" name={who} />
            <DataState query={query} label="the Home screen" empty="Home has nothing to show for this user.">
              {data => (
                <>
                  <HomePhone data={data} refreshError={query.isError} />
                  <p className="hint">Matches Figma 2.1 Home · revised (4208:4869) and Error · Home, kept content (4175:1742). Figma has no Home empty frame, so with no plan, groups or votes the cards use the app{'’'}s own empty text. Not drawn: {'“'}Add your availability{'”'} (the app leaves it out until round progress is wired) and the Up next {'“'}View plan{'”'} button (not in the frame).</p>
                </>
              )}
            </DataState>
          </div>
        )}
      </section>
      <aside className="studio-col" aria-label="Edit this screen">
        <section className="section">
          <h2>Edit this screen</h2>
          {!userId ? <p className="hint">Choose a user to see what they can change from here.</p> : (
            <DataState query={query} label="the Home screen" empty="Nothing to edit.">
              {data => <HomeEdit data={data} userId={userId} fetching={query.isFetching} refresh={() => void query.refetch()} />}
            </DataState>
          )}
        </section>
      </aside>
    </>
  );
}

const link = (screen: 'plan' | 'group', key: 'plan' | 'group', id: string, as: string) => screenHref(screen, withParams(new URLSearchParams(), { [key]: id, as }));

function Links({ children }: { children: ReactNode }) { return <div className="ha-links">{children}</div>; }

function HomeEdit({ data, userId, fetching, refresh }: { data: HomeData; userId: string; fetching: boolean; refresh: () => void }) {
  const now = new Date(data.generated_at).getTime();
  const planLinks = (id: string, label: string) => (
    <Links>
      <Link className="btn small" to={link('plan', 'plan', id, userId)} aria-label={`Open the Plan screen for ${label}`}>Open in Plan screen</Link>
      <Link className="btn small" to="/plans" aria-label={`Open Plans admin for ${label}`}>Plans admin</Link>
    </Links>
  );
  const groupLinks = (id: string, label: string) => (
    <Links>
      <Link className="btn small" to={link('group', 'group', id, userId)} aria-label={`Open the Group screen for ${label}`}>Open in Group screen</Link>
      <Link className="btn small" to="/groups" aria-label={`Open Groups admin for ${label}`}>Groups admin</Link>
    </Links>
  );
  return (
    <div className="stack">
      <div className="ha-bar">
        <button type="button" className="btn small" disabled={fetching} aria-busy={fetching} onClick={refresh}>{fetching ? 'Refreshing…' : 'Refresh'}</button>
        <span className="hint">Generated {when(data.generated_at)}</span>
      </div>
      <p className="hint">Home is built from plans, votes and groups, so it changes where those change. Edit the item, then Refresh. Cancelling a plan is in the Plan screen.</p>

      <div className="ha-sub" style={{ marginTop: 0 }}>
        <h3>Up next</h3>
        {data.up_next ? (
          <div className="ha-item">
            <span className="ha-item-title">{data.up_next.experience_name}</span>
            <span className="ha-item-sub">{shortWhen(data.up_next.start_at, data.up_next.time_zone)} · {data.up_next.group_name} · {data.up_next.going_count} going · {data.up_next.awaiting_count} no reply</span>
            {planLinks(data.up_next.id, data.up_next.experience_name)}
          </div>
        ) : <p className="hint">Nothing coming up that this user said Going to.</p>}
      </div>

      <div className="ha-sub">
        <h3>Needs your input ({data.needs_input_count})</h3>
        {data.needs_input.length === 0 ? <p className="hint">Nothing is waiting on this user.</p> : (
          <ul className="ha-list">
            {data.needs_input.map(item => (
              <li key={item.key} className="ha-item">
                <div className="ha-item-head">
                  <Badge tone={item.kind === 'vote' ? 'warn' : 'neutral'}>{item.kind === 'vote' ? 'Vote' : 'Answer'}</Badge>
                  <span className="ha-item-title">{needsTitle(item)}</span>
                </div>
                <span className="ha-item-sub">{needsDetail(item, now)}{item.kind === 'answer' ? ` · ${viewerStatusLabel(item.viewer_status)}` : ''}</span>
                {item.kind === 'answer' ? planLinks(item.id, item.title) : groupLinks(item.group_id, item.group_name)}
              </li>
            ))}
          </ul>
        )}
        <p className="hint" style={{ marginTop: 8 }}>Votes and RSVPs are answered by people in the app. The admin can{'’'}t answer for them.</p>
      </div>

      <div className="ha-sub">
        <h3>Your groups ({data.groups.length})</h3>
        {data.groups.length === 0 ? <p className="hint">This user is in no active group.</p> : (
          <ul className="ha-list">
            {data.groups.map(g => {
              const chip = groupChip(g.state);
              return (
                <li key={g.id} className="ha-item">
                  <div className="ha-item-head">
                    <span className="ha-item-title">{g.name}</span>
                    <Badge tone={chip.tone}>{chip.label}</Badge>
                    <Badge>{g.role}</Badge>
                  </div>
                  <span className="ha-item-sub">{groupStateLine(g, now)} · {g.member_count} {g.member_count === 1 ? 'member' : 'members'}{g.faces.length ? ` · ${g.faces.map(f => f.display_name).join(', ')}` : ''}</span>
                  {groupLinks(g.id, g.name)}
                  {g.next_plan && <Links><Link className="btn small" to={link('plan', 'plan', g.next_plan.id, userId)} aria-label={`Open the Plan screen for ${g.next_plan.name}`}>Open next plan: {g.next_plan.name}</Link></Links>}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <details className="more">
        <summary>Upcoming plans ({data.upcoming_plans.length})</summary>
        {data.upcoming_plans.length === 0 ? <p className="hint">None.</p> : (
          <ul className="ha-list" style={{ marginTop: 8 }}>
            {data.upcoming_plans.map(p => (
              <li key={p.id} className="ha-item">
                <div className="ha-item-head"><span className="ha-item-title">{p.experience_name}</span><Badge tone={p.state === 'cancelled' ? 'bad' : 'good'}>{p.state === 'cancelled' ? 'Cancelled' : 'Confirmed'}</Badge></div>
                <span className="ha-item-sub">{p.group_name} · {formatWhen(p.start_at)} · {viewerStatusLabel(p.viewer_status)} · {p.going_count} going</span>
                {planLinks(p.id, p.experience_name)}
              </li>
            ))}
          </ul>
        )}
      </details>
      <details className="more">
        <summary>Open votes ({data.open_picks.length})</summary>
        {data.open_picks.length === 0 ? <p className="hint">None.</p> : (
          <ul className="ha-list" style={{ marginTop: 8 }}>
            {data.open_picks.map(p => (
              <li key={p.id} className="ha-item">
                <div className="ha-item-head"><span className="ha-item-title">{p.title}</span><Badge tone={p.viewer_complete ? 'good' : 'warn'}>{p.viewer_complete ? 'Voted' : 'Not voted'}</Badge></div>
                <span className="ha-item-sub">{p.group_name} · {formatWhen(p.deadline)}</span>
                {groupLinks(p.group_id, p.group_name)}
              </li>
            ))}
          </ul>
        )}
      </details>
    </div>
  );
}
