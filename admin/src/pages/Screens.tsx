import { useCallback } from 'react';
import { Link, NavLink, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { UserSearch, userLabel } from '../components/pickers';
import { PageHead } from '../components/ui';
import { SCREENS, readParams, screenById, screenHref, withParams, type StudioParams, type Subject } from '../lib/screens';
import { ActivityScreen } from './screens/ActivityScreen';
import { AlbumScreen } from './screens/AlbumScreen';
import { BucketScreen } from './screens/BucketScreen';
import { DiscoverScreen } from './screens/DiscoverScreen';
import { HomeScreen } from './screens/HomeScreen';
import { GroupScreen } from './screens/GroupScreen';
import { PlanScreen } from './screens/PlanScreen';
import { ProfileScreen } from './screens/ProfileScreen';
import { useUserLabel } from './screens/shared';
import { s } from '../lib/json';

const NEEDS: Record<Subject, string> = { user: 'Needs a user', listing: 'Pick a listing', plan: 'Pick a plan', group: 'Pick a group' };

/** Every app screen, drawn on a phone from real data, with controls to change what it shows. */
export function Screens() {
  const { screen: id } = useParams();
  const [sp, setSp] = useSearchParams();
  const params = readParams(sp);
  const setParams = useCallback((change: Partial<StudioParams>) => setSp(prev => withParams(prev, change)), [setSp]);
  const def = screenById(id);

  if (!id) return <Navigate to={screenHref('discover', sp)} replace />;
  return (
    <>
      <PageHead title="Screens" />
      <div className="studio">
        <div className="studio-col">
          <section className="section" aria-labelledby="viewas-h">
            <h2 id="viewas-h">View as</h2>
            {params.as ? <ViewingAs id={params.as} onClear={() => setParams({ as: '' })} /> : (
              <UserSearch label="Search users" action={u => <button type="button" className="btn small" aria-label={`View as ${userLabel(u)}`} onClick={() => setParams({ as: s(u, 'id') })}>Select</button>} />
            )}
            <p className="hint" style={{ marginTop: 8 }}>Screens drawn from one person{'’'}s data need a user. Discover, Plan detail and Group hub work without one.</p>
          </section>
          <nav className="section" aria-label="Screens">
            <h2>Screen</h2>
            <ul className="screenlist" style={{ marginTop: 8 }}>
              {SCREENS.map(x => (
                <li key={x.id}>
                  <NavLink to={screenHref(x.id, sp)} className={({ isActive }) => (isActive ? 'on' : '')}>
                    <span>{x.label}</span><span className="sub">{NEEDS[x.needs]}</span>
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
        {!def ? (
          <section className="studio-col"><p className="state">There is no screen called {'“'}{id}{'”'}. <Link to={screenHref('discover', sp)}>Go to Discover</Link>.</p></section>
        ) : def.id === 'discover' ? <DiscoverScreen params={params} setParams={setParams} />
          : def.id === 'plan' ? <PlanScreen params={params} setParams={setParams} />
          : def.id === 'group' ? <GroupScreen params={params} setParams={setParams} />
          : def.id === 'home' ? <HomeScreen params={params} setParams={setParams} />
          : def.id === 'activity' ? <ActivityScreen params={params} setParams={setParams} />
          : def.id === 'profile' ? <ProfileScreen params={params} setParams={setParams} />
          : def.id === 'bucket' ? <BucketScreen params={params} setParams={setParams} />
          : <AlbumScreen params={params} setParams={setParams} />}
      </div>
    </>
  );
}

function ViewingAs({ id, onClear }: { id: string; onClear: () => void }) {
  const name = useUserLabel(id);
  return (
    <div className="viewas">
      <span>{name}</span>
      <button type="button" className="btn small" onClick={onClear}>Change user</button>
    </div>
  );
}
