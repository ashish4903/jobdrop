import ChannelBanner from './ChannelBanner.jsx';

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>Fresh job openings, all in one place.</h1>
        <p className="lead">Search, filter and apply. Share any opening with one tap.</p>
      </section>
      <ChannelBanner />
      <section className="empty card">
        <h2>Openings are on their way</h2>
        <p className="muted">The first jobs will appear here soon. Check back shortly.</p>
      </section>
    </>
  );
}
