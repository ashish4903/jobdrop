# Changelog

## Unreleased

### Added
- Visitor analytics, free and cookieless: Vercel Web Analytics (page views, top pages, referrers, countries, devices) and Speed Insights. Admin pages are never counted, and only the list filters and `utm_*` campaign tags are kept from addresses (no search words or shared text). About and the footer now say "no tracking cookies". Turn both on in the Vercel project (Analytics and Speed Insights → Enable).
- Follow any company's careers page: when Find job board finds no board, **Follow this page anyway** saves the page, and the automatic checks read it (`scripts/harvest/site.js`, no AI). They find job pages from the page's links (also after opening it in headless Chromium, for pages built by scripts), its next pages, an "all jobs" link or the sitemaps, and read each new job page's JobPosting data, or else its heading and text ("Read from the page · check details", never published automatically). robots.txt is obeyed, one request per second per host, at most 150 new pages per company per run, and Admin says why a site can't be read (bot check, robots.txt, login, a board to follow instead, no job pages). Run `supabase/schema.sql` again (adds `sources.url` and `site_seen`, the `site` source type, the `page` method and `bot_site_seen`).
- Automatic company feed checks, twice a day and free: a GitHub Action (`.github/workflows/harvest.yml`) reads every followed company, saves roles in your places for review in a new `feed_roles` table (Admin's Suggested now reads it, so it opens instantly), publishes new roles of companies switched to **Auto-publish**, and closes jobs whose role was missing from two complete runs. It signs in as a limited feed bot user (no service key) that can only call five `bot_*` functions. Admin shows when each company was last checked and why a check failed, and warns if the runs stop. Run `supabase/schema.sql` again and follow "Set up the feed bot" at its end.
- Company feeds can follow Workday careers sites (`<company>.wdN.myworkdayjobs.com/<site>`, e.g. BrowserStack and Postman), and Find job board now recognises them. Every role is listed and up to 20 in your places get their full description; requests go one at a time, and a site's bot check stops further requests. Run the "Which boards are allowed" lines of `supabase/schema.sql` again.
- Find job board: in Company feeds, paste a company's own careers page (e.g. `acme.com/careers`) and JobDrop finds the Greenhouse, Lever, Ashby, SmartRecruiters or CareerPuck board behind it, or says which unsupported system (Workday, iCIMS, …) it uses. A new `/api/detect` function opens only public https pages, with redirect, time and size limits, and answers with the boards found, never the page. No database change.
- Company feeds can follow CareerPuck job boards (`app.careerpuck.com/job-board/<company>`, e.g. Avalara), with the salary range at the top of the description. Run the "Which boards are allowed" lines of `supabase/schema.sql` again.
- Company feeds in `/admin`: follow companies' public job boards (Greenhouse, Lever, Ashby, SmartRecruiters) with place keywords, review suggested roles and publish them through the usual job form (filled in from the board), skip the ones you won't post, and close posted jobs the company has taken down. Boards are read by a new `/api/feeds` function, cached for 30 minutes. Run `supabase/schema.sql` again to add the `sources` and `feed_skips` tables and the `jobs.feed_key` column.
- Share from the LinkedIn app: JobDrop can be installed as an app on Android (manifest, icons and a service worker that caches nothing) and then appears in the share menu. On the admin's phone a shared post opens the Add a job form already filled in; on anyone else's phone it fills the public Share a job form. `/admin` has an Install JobDrop app button and the steps.
- Usage & clean-up panel in `/admin`: database and poster storage against the free limits, counts of everything stored, and one tap to delete jobs that ended more than 60 days ago (with their posters). Run `supabase/schema.sql` again to add `admin_usage()`.
- Feedback: a `/feedback` page (rating, type, message, and an optional email or phone for a reply, visible only to the admin) and a "Was this job helpful?" 👍/👎 on job pages. The admin sees feedback with reply links and per-job vote totals in `/admin`. Run `supabase/schema.sql` again to add the `feedback` and `job_votes` tables.
- Share a job: anyone can send an opening from `/share` (a link, optional details, and an optional "Shared by <first name>" credit). Shared jobs are private until the admin publishes them from `/admin` > Shared with you, where "Add as job" fills in the job form. Links already on the site point to that job instead. Run `supabase/schema.sql` again to add the `submissions` table and the `shared_by` column.
- Success stories: a `/stories` page and a home-page section where people who found work can share their story (first name or Anonymous, with a permission tick). Stories appear only after the admin approves them in `/admin`; email addresses, phone numbers and full names are refused by the form and the database. Run `supabase/schema.sql` again to add the `stories` table.
- "Help a friend find work too": after someone taps Apply and comes back to the tab, a small prompt offers a ready-made WhatsApp message (or a link to copy) to share JobDrop. Shown at most once a week; only the date it was last shown is kept, in the visitor's browser.
- Save jobs with a heart on any card or job page; a Saved page (`/saved`) with a count in the header. Saved jobs stay on the visitor's device only.
- Quick filters (Fresher-friendly, Remote, Internships, Closing soon) and a sort by newest or closing soon, all kept in the URL.
- "Similar openings" at the bottom of each job page (same field, city, level or skills).
- An Admin link in the header, shown only on a device where the admin has signed in.
- Shared job links show a preview card (title, company, location, type, experience, last date and a JobDrop image) in WhatsApp and other apps.
- Job pages carry Google for Jobs data (JobPosting), so openings can appear in Google's job search; closed or expired jobs answer 404 with noindex.
- `/sitemap.xml` with every open job, and `/robots.txt` keeping `/admin` out of search engines.
- A daily GitHub Action keeps the free Supabase project from pausing.
- "Sunrise" design: a sunrise sky with a rising sun and hills behind the top of each page (dusk in dark mode), the Bricolage Grotesque display font, colourful company letter badges, swipeable field chips with counts, "New" and "closing soon" labels, live counts in the hero, a filter panel, cards that lift and fade in, an always-visible Apply and WhatsApp bar on phones, illustrated empty states and a redesigned About page.
- Site shell: header, footer, home page, About page and a not-found page, with mobile-first light and dark styles.
- Database setup (`supabase/schema.sql`): jobs table, admin list, poster storage, and security rules so only the admin can add or change jobs.
- A safety notice against fake job offers that ask for money.
- CI: lint, tests and build on every pull request.
- Job list with search and filters (type, experience, location, work mode, field), kept in the URL so a filtered list can be shared.
- Job page: details, an Apply button (company link, email or the original post), Share on WhatsApp, Copy link and the original post link.
- Jobs past their last date to apply disappear by themselves.
- Admin page (`/admin`): email-link sign-in for the admin only; add, edit, close, reopen and delete jobs; paste a LinkedIn post to fill the form (with a warning about phone numbers); duplicate warning; optional hiring poster, shrunk to WebP in the browser; share right after publishing.

### Changed
- The feed run's GitHub Action installs headless Chromium, allows 60 minutes and uses the Node 24 versions of the checkout and setup-node actions.
- The job list now comes from `/api/jobs`, cached by Vercel for 2 minutes and without descriptions (job pages load their own), so database traffic stays within the free plan as visits grow. The admin's device still reads the database directly.
- Richer colours and alignment: deeper headings and softer lead text, coloured tags by kind (place, work mode, type, level), a thin accent in each company's colour on every card, a "Latest openings" heading with a count, and a darker WhatsApp green that passes contrast checks.
- Job pages on wide screens use two columns: details on the left, and a sticky "Ready to apply?" panel (deadline, Apply, share) with the safety note on the right, lined up with the logo and menu.
- Larger tap target for the logo link.

### Fixed
- Quick filter chips (Fresher-friendly, Remote, …) and field chips: the emoji and label now sit on one centred line on every phone, and quick chips have a solid fill instead of showing the hill edge through them. The hero pills all share one height and text line.
- The paste helper now files SRE, cloud, mobile and security roles under Software.
