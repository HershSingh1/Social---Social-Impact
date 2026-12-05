import { useEffect, useState } from 'react';
import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Session } from '@supabase/supabase-js';
import { api, configError, supabase } from './api';
import { ErrorBanner, errorText } from './components/ui';
import { Catalog } from './pages/Catalog';
import { ListingEditor } from './pages/ListingEditor';
import { Collections } from './pages/Collections';
import { Moderation } from './pages/Moderation';
import { Users } from './pages/Users';
import { Groups } from './pages/Groups';
import { Plans } from './pages/Plans';
import { Media } from './pages/Media';
import { Notifications } from './pages/Notifications';
import { Demo } from './pages/Demo';
import { Screens } from './pages/Screens';

function useSession() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    void supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);
  return session;
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="center"><div className="card narrow"><div className="brand big">Figo <span>Admin</span></div>{children}</div></main>;
}

function SignIn() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const go = async () => {
    setBusy(true); setError(null);
    const { error: e } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
    if (e) { setError(e.message); setBusy(false); }
  };
  return (
    <Centered>
      <p>Internal tool for managing Figo content and people. Sign in with the Google account that has been added as a reviewer.</p>
      {error && <ErrorBanner message={error} />}
      <button type="button" className="btn primary" onClick={() => void go()} disabled={busy}>{busy ? 'Opening Google…' : 'Sign in with Google'}</button>
    </Centered>
  );
}

const signOut = () => void supabase.auth.signOut();

export function App() {
  const session = useSession();
  const qc = useQueryClient();
  const userId = session?.user.id;
  const admin = useQuery({ queryKey: ['whoami', userId], queryFn: api.whoami, enabled: !!userId, retry: false });

  useEffect(() => { if (!userId) qc.clear(); }, [userId, qc]); // never show one account's data to the next

  if (configError) return <Centered><ErrorBanner message={configError} /></Centered>;
  if (session === undefined) return <Centered><p role="status">Loading…</p></Centered>;
  if (!session) return <SignIn />;
  if (admin.isPending) return <Centered><p role="status">Checking access…</p></Centered>;
  if (admin.isError) {
    return (
      <Centered>
        <ErrorBanner message={`Couldn't check admin access. ${errorText(admin.error)}`} onRetry={() => void admin.refetch()} />
        <button type="button" className="btn" onClick={signOut}>Sign out</button>
      </Centered>
    );
  }
  if (!admin.data) {
    return (
      <Centered>
        <h1>You're not an admin</h1>
        <p>{session.user.email} isn't on the reviewers list. Ask someone with access to add you to private.reviewers.</p>
        <button type="button" className="btn" onClick={signOut}>Sign out</button>
      </Centered>
    );
  }

  const link = (to: string, label: string) => <NavLink to={to} className={({ isActive }) => (isActive ? 'on' : '')}>{label}</NavLink>;
  return (
    <div className="shell">
      <nav className="side" aria-label="Main">
        <div className="brand">Figo <span>Admin</span></div>
        <h2>Content</h2>
        {link('/catalog', 'Catalog')}{link('/collections', 'Collections')}{link('/moderation', 'Moderation')}
        <h2>People</h2>
        {link('/users', 'Users')}{link('/groups', 'Groups')}{link('/plans', 'Plans')}{link('/media', 'Media')}{link('/notifications', 'Notifications')}
        <h2>Screens</h2>
        {link('/screens', 'Screens studio')}
        <h2>Demo</h2>
        {link('/demo', 'Demo data')}
        <div className="who">
          <span>{session.user.email}</span>
          <button type="button" className="btn small" onClick={signOut}>Sign out</button>
        </div>
      </nav>
      <main className="main">
        <Routes>
          <Route path="/" element={<Navigate to="/catalog" replace />} />
          <Route path="/catalog" element={<Catalog />} />
          <Route path="/listings/new" element={<ListingEditor />} />
          <Route path="/listings/:id" element={<ListingEditor />} />
          <Route path="/collections" element={<Collections />} />
          <Route path="/moderation" element={<Moderation />} />
          <Route path="/users" element={<Users />} />
          <Route path="/groups" element={<Groups />} />
          <Route path="/plans" element={<Plans />} />
          <Route path="/media" element={<Media />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/screens" element={<Screens />} />
          <Route path="/screens/:screen" element={<Screens />} />
          <Route path="/demo" element={<Demo />} />
          <Route path="*" element={<p className="state">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
