import { SITE_NAME } from '../lib/config.js';

export default function About() {
  return (
    <article className="prose">
      <h1>About {SITE_NAME}</h1>
      <p>
        {SITE_NAME} collects job openings in one place, so you don't have to scroll through
        WhatsApp groups to find them. Every opening can be searched, filtered and shared with a single link.
      </p>
      <h2>Where the jobs come from</h2>
      <p>
        Each opening is added by hand from a public post, usually on LinkedIn, and links back to
        that original post. Always apply through the company's own link or email shown on the job page.
        Openings are removed after their last date to apply.
      </p>
      <h2>Free, and private</h2>
      <p>
        {SITE_NAME} is a free initiative to help jobseekers. There are no ads, no sign-up and no tracking:
        the site doesn't store anything about you.
      </p>
    </article>
  );
}
