// /admin: sign-in, then the job list, the add/edit form and the "published" screen.
// Loaded on demand, so visitors never download it.
import { useEffect, useState } from 'react';
import { supabase } from './supabase.js';
import { isAdmin } from './adminApi.js';
import { hasBackend } from '../lib/config.js';
import { setAdminHint } from '../lib/saved.js';
import Login from './Login.jsx';
import AdminJobs from './AdminJobs.jsx';
import AdminStories from './AdminStories.jsx';
import AdminSubmissions from './AdminSubmissions.jsx';
import AdminFeeds from './AdminFeeds.jsx';
import AdminFeedback from './AdminFeedback.jsx';
import AdminUsage from './AdminUsage.jsx';
import InstallApp from './InstallApp.jsx';
import JobForm from './JobForm.jsx';
import Published from './Published.jsx';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FEED_KEY = /^(greenhouse|lever|ashby|smartrecruiters|careerpuck|workday|site):[A-Za-z0-9_.-]{1,60}:[A-Za-z0-9_-]{1,80}$/;

function useNoIndex() {
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
}

export default function Admin({ query }) {
  useNoIndex();
  const [session, setSession] = useState(undefined); // undefined while checking
  const [admin, setAdmin] = useState({ user: null, ok: null, error: '' });

  useEffect(() => {
    if (!hasBackend) return undefined;
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  const userId = session?.user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    isAdmin()
      .then(ok => {
        if (!alive) return;
        setAdmin({ user: userId, ok, error: '' });
        setAdminHint(ok); // shows the Admin link in the header on this device only
      })
      .catch(e => alive && setAdmin({ user: userId, ok: null, error: e.message }));
    return () => { alive = false; };
  }, [userId]);

  if (!hasBackend) return <p className="muted">The site isn't connected to its database yet.</p>;
  if (session === undefined) return <p className="muted">Loading…</p>;
  if (!session) return <Login />;

  const signOut = () => {
    setAdminHint(false);
    supabase().auth.signOut();
  };
  const bar = (
    <div className="admin-bar">
      <span className="muted small">Signed in as {session.user.email}</span>
      <button type="button" className="link-button" onClick={signOut}>Sign out</button>
    </div>
  );

  if (admin.user !== userId) return <>{bar}<p className="muted">Checking access…</p></>;
  if (admin.error) return <>{bar}<p className="form-error">Couldn't check access: {admin.error}</p></>;
  if (!admin.ok) {
    return (
      <>
        {bar}
        <section className="card narrow">
          <h1>Not an admin</h1>
          <p className="muted">This account can't add jobs. If it's yours, add it to the admins list in Supabase (see the end of supabase/schema.sql).</p>
        </section>
      </>
    );
  }

  const edit = query.get('edit');
  const done = query.get('done');
  let page;
  const from = query.get('from');
  const feed = query.get('feed');
  if (query.has('new')) {
    page = (
      <JobForm
        key={`new-${from || ''}-${feed || ''}`}
        from={from && UUID.test(from) ? from.toLowerCase() : undefined}
        fromApp={query.has('shared')}
        feedKey={feed && FEED_KEY.test(feed) ? feed : undefined}
      />
    );
  }
  else if (edit && UUID.test(edit)) page = <JobForm key={edit} id={edit.toLowerCase()} />;
  else if (done && UUID.test(done)) page = <Published id={done.toLowerCase()} />;
  else page = <><AdminJobs /><AdminSubmissions /><AdminFeeds /><AdminFeedback /><AdminStories /><AdminUsage /><InstallApp /></>;

  return <>{bar}{page}</>;
}
