import Link from './Link.jsx';

export default function NotFound({ title = 'Page not found', text = "This page doesn't exist." }) {
  return (
    <section className="empty card">
      <h1>{title}</h1>
      <p className="muted">{text}</p>
      <Link className="button" to="/">See all jobs</Link>
    </section>
  );
}
