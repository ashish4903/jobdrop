import { Suspense, lazy, useEffect } from 'react';
import { useRoute } from './lib/router.js';
import { SITE_NAME } from './lib/config.js';
import '@fontsource-variable/bricolage-grotesque/wght.css';
import Header from './components/Header.jsx';
import Sky from './components/Sky.jsx';
import Footer from './components/Footer.jsx';
import Home from './components/Home.jsx';
import About from './components/About.jsx';
import JobPage from './components/JobPage.jsx';
import Saved from './components/Saved.jsx';
import Stories from './components/Stories.jsx';
import ShareJob from './components/ShareJob.jsx';
import Feedback from './components/Feedback.jsx';
import NotFound from './components/NotFound.jsx';

// The admin pages (and the Supabase library they use) load only on /admin.
const Admin = lazy(() => import('./admin/Admin.jsx'));

const TITLES = { home: `${SITE_NAME} · Fresh job openings`, about: `About · ${SITE_NAME}`, saved: `Saved jobs · ${SITE_NAME}`, stories: `Success stories · ${SITE_NAME}`, share: `Share a job · ${SITE_NAME}`, feedback: `Feedback · ${SITE_NAME}`, admin: `Admin · ${SITE_NAME}` };

export default function App() {
  const route = useRoute();

  useEffect(() => {
    // Job pages set their own title once the job has loaded.
    if (route.page !== 'job') document.title = TITLES[route.page] || SITE_NAME;
  }, [route.page]);

  let page;
  if (route.page === 'home') page = <Home query={route.query} />;
  else if (route.page === 'job') page = <JobPage key={route.id} id={route.id} />;
  else if (route.page === 'about') page = <About />;
  else if (route.page === 'saved') page = <Saved />;
  else if (route.page === 'stories') page = <Stories />;
  else if (route.page === 'share') page = <ShareJob query={route.query} />;
  else if (route.page === 'feedback') page = <Feedback query={route.query} />;
  else if (route.page === 'admin') page = <div className="wrap"><Suspense fallback={<p className="muted">Loading…</p>}><Admin query={route.query} /></Suspense></div>;
  else page = <div className="wrap"><NotFound /></div>;

  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <Sky page={route.page} />
      <Header page={route.page} />
      <main id="main" key={route.page} className="page-in">{page}</main>
      <Footer page={route.page} />
    </>
  );
}
