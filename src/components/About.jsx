import { SITE_NAME } from '../lib/config.js';

const POINTS = [
  ['🔎', 'One place, not fifty groups', `${SITE_NAME} collects openings in one place, so you don't have to scroll through WhatsApp groups to find them. Search, filter, and share any job with a single link.`],
  ['🤲', 'Hand-picked', "Each opening is added by hand from a public post, usually on LinkedIn, and links back to it. Always apply through the company's own link or email shown on the job page."],
  ['⏳', 'Always fresh', 'Openings disappear by themselves after their last date to apply, so what you see is still open.'],
  ['🤲', 'Share a job', `Seen an opening? Send it on the Share a job page. Every shared job is checked before it goes live, and you can choose to be credited with your first name.`],
  ['🎉', 'Success stories', `Found work through ${SITE_NAME}? Share your story on the Stories page. Every story is reviewed before it appears, shows only a first name (or Anonymous), and never includes contact details.`],
  ['💬', 'Tell us what you think', `Ideas, problems or kind words: send them from the Feedback page. Leave an email or phone number only if you'd like a reply; only the ${SITE_NAME} team sees it.`],
  ['💛', 'Free, and private', `${SITE_NAME} is a free initiative to help jobseekers. No ads, no sign-up and no tracking cookies: the site stores nothing about you, except what you choose to send us (like a story, or a contact for a reply). We only count visits and page speed anonymously (Vercel Web Analytics), without cookies or anything that identifies you.`],
];

export default function About() {
  return (
    <article className="about wrap">
      <header className="page-hero">
        <p className="eyebrow"><span aria-hidden="true">☀️</span> About</p>
        <h1>Helping people find work, <span className="glow">for free.</span></h1>
      </header>
      <ul className="about-grid">
        {POINTS.map(([emoji, title, text]) => (
          <li key={title} className="card">
            <span className="about-emoji" aria-hidden="true">{emoji}</span>
            <h2>{title}</h2>
            <p className="muted">{text}</p>
          </li>
        ))}
      </ul>
    </article>
  );
}
