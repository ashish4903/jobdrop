# JobDrop

Free job openings in one place: search, filter, apply, and share any opening with one link
instead of forwarding text and images across WhatsApp groups.

- No ads, no sign-up and no tracking cookies. The site stores nothing about visitors; visits and
  page speed are counted anonymously (see "Visitor analytics").
- Each opening is added by hand from a public post and links back to it.
- Openings disappear by themselves after their last date to apply.

## Run it locally

```sh
npm install
cp .env.example .env   # fill in the Supabase URL and anon key
npm run dev
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Local dev server |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |
| `npm run build` | Production build in `dist/` |

## Set up the free backend (Supabase)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql) and run it.
3. Follow the "Make yourself the admin" steps at the end of that file.
4. From **Project Settings > API**, copy the project URL and the `anon` public key into `.env`
   (and into the Vercel project's environment variables). Never use the `service_role` key here.

5. In **Authentication > URL Configuration**, set **Site URL** to the live site
   (e.g. `https://jobdrop-rho.vercel.app`) and add `https://<your-site>/admin` to **Redirect URLs**
   (plus `http://localhost:5173/admin` for local work). Sign-in links only go to these addresses.

The `anon` key is public by design. What protects the data is row-level security in
`schema.sql`: visitors can only read open jobs, and only admins can add or change them.

**Updating an existing project:** `schema.sql` is safe to run again. After pulling a change
that touches it (for example success stories), paste the whole file into the SQL Editor and run it.

## Adding jobs

Open `/admin`, enter the admin email and open the sign-in link from that email.

1. **+ Add job**, paste the post's text and press **Fill the form**. Check every field: the
   helper only guesses from patterns, and warns about phone numbers in the text.
2. Paste the original post's link (on LinkedIn: Share > Copy link).
3. Optionally add the company's own hiring poster. It's resized and saved as WebP under 200 KB.
4. **Publish**, then share the link to WhatsApp from the next screen.

Jobs can be edited, closed (hidden but kept), reopened or deleted from the list. A warning appears
if the same apply link or original post is already on the site.

Supabase's built-in email service only sends a few emails per hour, and only to addresses of
people in your Supabase organization. That's enough for one admin. For more, add your own
SMTP server under Authentication > Emails.

### From the LinkedIn app (Android)

JobDrop can be installed as an app, and then it shows up in Android's share menu.

1. On your phone, sign in to `/admin` in Chrome. Under **Share from the LinkedIn app**, tap
   **Install JobDrop app** (or Chrome's ⋮ menu > **Add to Home screen** > **Install**).
2. In LinkedIn, open a job post, tap **Share** (or **Send**) and pick **JobDrop**.
3. The **Add a job** form opens, filled in from what was shared. LinkedIn usually sends only the
   post's link and a line of text, so open the post, copy its text into **Paste the post** and press
   **Fill the form**. Selecting the post's text and sharing that to JobDrop sends everything at once.

This works only on the phone where you're signed in to Admin. On anyone else's phone, a share opens
the public **Share a job** form, already filled in, and comes to you for review like any shared job.
The shared text stays in the browser tab (session storage) and never goes into the address bar.

The app has a service worker (`public/sw.js`) only because phones need one to install a site. It
caches nothing, so the job list is always fresh. iPhones can add JobDrop to the home screen but don't
offer it in the share menu.

## Shared jobs

Anyone can send an opening from `/share`: a link (LinkedIn post, careers page or application
form), optional details, and optionally their first name with a "Shared by" credit.

- Shared jobs are never public. They appear in `/admin` under **Shared with you**, oldest first.
- **Add as job** opens the usual form, filled in from the link and details (and the credit, if
  they asked for it). Check that the job is real and open, then **Publish**: the shared job is
  cleared automatically. **Dismiss** removes one you won't post.
- Links must be `https`; tracking parameters such as `utm_*` are removed. Phone numbers in the
  details are refused. If the link is already on the site, the visitor is shown that job instead.
- If 100 shared jobs are waiting, new ones are refused until you review some.

## Company feeds

Many companies list their openings on a hosted job board with a public API. JobDrop can follow
those boards, or any careers page, and suggest new roles for you to review. Nothing is posted
without your review unless you switch on **Auto-publish** for a company.

**Supported boards** (the careers-page link tells you which one a company uses):

| Board | Careers-page link looks like |
| --- | --- |
| Greenhouse | `boards.greenhouse.io/<company>` or `job-boards.greenhouse.io/<company>` |
| Lever | `jobs.lever.co/<company>` |
| Ashby | `jobs.ashbyhq.com/<company>` |
| SmartRecruiters | `jobs.smartrecruiters.com/<company>` |
| CareerPuck | `app.careerpuck.com/job-board/<company>` |
| Workday | `<company>.wd5.myworkdayjobs.com/<site>` (any `wdN` number) |

You don't need to find the board yourself: paste the company's own careers page (for example
`acme.com/careers`) and press **Find job board**. `/api/detect` opens that page once and looks for
links to these boards in it (pattern matching only, no AI). It names the hiring system when the page
has no public job feed, such as iCIMS, SuccessFactors, Taleo or Darwinbox. When no board is found,
**Follow this page anyway** follows the careers page itself (see "Any careers page" below).
LinkedIn and Naukri can't be followed: their terms don't allow it.

`/api/detect` only opens public `https` pages: no IP addresses or local names, nothing that
resolves to a private address, at most 3 redirects (each checked again), 8 seconds and 2 MB. It
answers with the boards found, never the page itself, and is cached for a day.

CareerPuck's job list is public (its own pages read it, without a login, and its robots.txt allows
everything) but isn't documented for other apps, so it could change. If it does, the company shows
"Couldn't load" and nothing else is affected.

Workday careers sites read their jobs from a public JSON address on the same host
(`/wday/cxs/<company>/<site>/jobs`), also without a login and also not documented for other apps.
JobDrop lists every role (20 per request, up to 500), then loads the full description of up to 20
roles in your places. Workday turns away bursts, so requests go one at a time with a short pause,
within 25 seconds. Some companies put their Workday site behind a bot check (Cloudflare); JobDrop
then stops asking straight away and keeps the roles it listed, with title, location, date and link
but no description, as with SmartRecruiters.

**In `/admin` > Company feeds:**

1. **Follow a company:** paste its careers page or board link, add place keywords (for example
   `india, pune, remote`) and press **Find job board** (for a company page) or **Test** (for a
   board link) to see how many roles match. Then **Add company**.
2. **Suggested:** roles in your places that you haven't posted or skipped, saved by the automatic
   checks (below). A company the automatic checks haven't reached yet (just added, or before the
   checks are set up) is read live through `/api/feeds` (cached for 30 minutes) when you open Admin.
   Roles marked **Read from the page · check details** come from a careers page without job data
   (see below): check every field.
   - **Review & publish** opens the job form filled in from the board: title, company, location,
     apply link and description, plus a guess at the type, work mode, level and field. Check it
     and publish.
   - **Skip** hides a role for good.
3. **No longer listed by the company:** an open job you published from a feed whose role has
   gone from the company's board. It's usually filled. **Close** hides it. Only boards that
   loaded fully are compared, so a board that's down never suggests closing anything.

**Pause** stops checking a company; **Remove** stops following it (jobs you posted stay).
**Auto-publish** makes a company's new roles go live without review (see below); **Stop
auto-publish** turns it off.

### Automatic checks (free, twice a day)

`.github/workflows/harvest.yml` runs `scripts/harvest/run.js` at 01:30 and 13:30 UTC (7 AM and
7 PM in India), and any time from the Actions tab (**Check company feeds** → **Run workflow**).
GitHub Actions is free for public repositories. For each active company it:

1. reads the job board (Workday gets up to 60 full descriptions per company, within 2 minutes);
2. saves the roles in your places, at most 500, in `feed_roles` for Suggested, and the keys of
   every role on the board. A company whose check fails keeps its roles and shows why;
3. publishes roles of companies set to **Auto-publish**, but only roles first seen after it was
   switched on (never the backlog), read from a board or from job data (never by page rules), not
   skipped and not already posted. Each goes
   through the same checks as the job form, or stays in Suggested;
4. closes published jobs whose role was missing from **two complete** runs in a row. A partial
   or failed run never counts.

The run's summary (each company, what was published, skipped and closed) is on its page in the
Actions tab, and GitHub emails you if a run fails. Admin shows "last run … ago", and warns when
no run has happened for over 26 hours: GitHub pauses schedules in repositories with no changes
for 60 days, and **Run workflow** starts them again.

**Security:** the run signs in as a separate **feed bot** user, never with the service key. The
bot has no rights on any table. It can only call six functions in `supabase/schema.sql`
(`bot_sources`, `bot_save`, `bot_site_seen`, `bot_to_publish`, `bot_publish`, `bot_close_gone`), each of which
checks that the caller is the bot and does one narrow thing. `bot_publish` re-checks that the
role may be published. Its password lives only in GitHub's encrypted secrets.

**Set up once** (also at the end of `supabase/schema.sql`):

1. Run `supabase/schema.sql` again.
2. Supabase → Authentication → Users → **Add user** → **Create new user**: an email used only for
   this (it never receives mail) and a long random password. Tick **Auto Confirm User**.
3. In the SQL Editor:
   `insert into public.bots (user_id) select id from auth.users where email = '<that email>';`
4. GitHub → the repository → Settings → Secrets and variables → Actions:
   - **Secrets:** `JOBDROP_BOT_EMAIL`, `JOBDROP_BOT_PASSWORD`
   - **Variables:** `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (the public values the site uses)
5. Actions → **Check company feeds** → **Run workflow**, then open Admin.

### Any careers page

A company without a supported board can still be followed through its own careers page: paste it,
press **Find job board**, then **Follow this page anyway**. Only the automatic checks read these
pages (`scripts/harvest/site.js`, no AI); until the first run, the company shows "Waiting for the
first automatic check". Each run:

1. **Finds job pages:** links on the careers page that look like one job (`/jobs/1234`,
   `/careers/details/29946`, `/positions/senior-data-engineer`, `?gh_jid=…`), its next pages, and
   the same page opened in a headless browser (Chromium, through Playwright), since many careers
   pages fill in their jobs with scripts. A landing page's "Explore all jobs" link is followed once.
   Only when none of that finds a job are the site's sitemaps used.
2. **Reads each new job page,** at most 150 per company per run (the rest wait for the next run):
   - **Job data** (JobPosting JSON-LD, the format Google for Jobs reads) gives the title, location,
     type, date and description exactly as the company published them. Expired postings are skipped.
   - **Page rules** for pages without job data: the main heading is the title, the page's own main
     text is the description, and a "Location" line is the location. A page only counts as a job
     with a job-like text (responsibilities, requirements, …) and an Apply button or link. These
     roles show **Read from the page · check details** and are never published automatically.
   - Places are matched against the location, or the top of the page when there is no location line.
3. **Remembers** pages that aren't jobs or are outside your places (`sources.site_seen`), so they
   aren't opened again, and only opens new job pages.
4. **Checks saved roles that are no longer linked** by opening their page once more: a role only
   counts as taken down when its page is gone (404/410), expired or no longer a job.

**Polite and safe:** a named user agent (`JobDropBot`), robots.txt is obeyed for `JobDropBot`
and `*` (a careers page that robots.txt closes is not read at all), at most one request per second
per host, only public `https` pages with each redirect checked again, 15 seconds and 2 MB per page,
60 seconds per page in the browser and 4 minutes per company.

**What can't be read** (Admin shows why on the company's row):

| Shown | Why |
| --- | --- |
| This site blocks automated visits. | A bot check (Cloudflare), or 403/429. JobDrop doesn't get round these. |
| The site asks tools not to read its careers page (robots.txt). | The site's own rules. |
| The careers page needs a login. | Jobs behind a sign-in. |
| This page lists its jobs on Greenhouse (…). Follow that board instead. | The page links to a supported board. |
| No job pages found on this careers page. | Openings without their own page (only a list, a PDF or an image), or links that don't look like jobs. Add these by hand. |

`/api/feeds` calls only those fixed API hosts (for Workday, `<company>.wdN.myworkdayjobs.com`), with a checked company name, and sends back at
most 150 roles. The `sources` and `feed_skips` tables can only be read or changed by the admin,
and `feed_roles` can only be read by the admin (the bot writes it through `bot_save`).

## Visitor analytics

Free on Vercel's Hobby plan: **Web Analytics** (page views, visitors, top pages, referrers,
countries, devices; 50,000 events a month) and **Speed Insights** (real visitors' page speed;
10,000 data points over 30 days). Both are cookieless, collect no personal data and load from the
site's own `/_vercel/` path, so the Content-Security-Policy is unchanged.

Before anything is sent, `src/lib/analytics.js` drops the `/admin` pages and removes everything
from the address except the list filters (`type`, `mode`, `exp`, `cat`, `loc`, `soon`, `sort`) and
`utm_source`/`utm_medium`/`utm_campaign`. Search words and text shared to `/share` are never sent.
Custom events aren't used (they're not part of the Hobby plan).

**Turn it on once:** Vercel dashboard → the `jobdrop` project → **Analytics** → **Enable**, and
**Speed Insights** → **Enable**. Data appears after the next deploy. If a month's events run out,
Vercel pauses collection for a few days; the site itself is unaffected.

## Feedback

- **Feedback page** (`/feedback`, linked in the footer): an optional 1–5 rating, a type
  (idea, problem, praise, other) and a message. People may leave an **email or phone number only
  if they'd like a reply**. It's visible only to the admin and deleted together with the message.
- In `/admin` under **Feedback**: **Reply by email**, or **Call** / **WhatsApp** for phone numbers
  (10-digit numbers are treated as Indian), and **Delete**.
- **"Was this job helpful?"** on every job page: one anonymous 👍/👎 per job per device (remembered
  in the browser). Only the job and the answer are stored, and only the admin sees the totals,
  shown next to each job in `/admin`. Votes are removed with their job.
- Flood guards: no new feedback while 200 messages are waiting; at most 2,000 votes per job.

## Success stories

Anyone can send a story from `/stories`. Nothing appears until you approve it:

- Open `/admin`. Under **Success stories**, new ones are marked **Waiting**.
- **Approve** puts a story on the site (home page and `/stories`). **Unpublish** hides it again,
  and **Delete** removes it for good.
- Only a first name (one word) or "Anonymous" is shown. The form and the database both reject
  email addresses and phone numbers, and a story is only accepted with the permission tick.
- If 50 stories are waiting, new ones are refused until you review some (a guard against spam).

## Free-tier limits

JobDrop runs on free plans. What matters as it grows:

| Limit (free plan) | What uses it | What keeps it low |
| --- | --- | --- |
| Supabase database, 500 MB | Jobs (a few KB each), stories, shares, feedback, votes | **Usage & clean-up** in `/admin`: delete jobs that ended more than 60 days ago |
| Supabase storage, 1 GB | Posters (WebP, under 200 KB each) | Posters are deleted with their job |
| Supabase egress, about 5 GB a month | Every request the site makes to Supabase | Visitors get the job list from `/api/jobs`, cached by Vercel for 2 minutes and without descriptions, so the database answers about once every 2 minutes rather than once per visit. Job pages load just their own job |
| Supabase pauses after 7 idle days | — | The daily keep-alive Action |
| Vercel Hobby: bandwidth and function calls | Pages, `/api/jobs`, job previews, sitemap | Edge caching on every API response |

New and changed jobs reach visitors within about 2 minutes. On the admin's own device the list
always reads the database directly. Check the numbers in Supabase (Project > Usage) now and then.
If the site outgrows the free plans, Supabase Pro and Vercel Pro are the next step (and Vercel
Hobby is for non-commercial use only).

## Settings

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anon key |
| `VITE_WHATSAPP_CHANNEL_URL` | Optional WhatsApp Channel link; the banner is hidden while empty |
| `SITE_URL` | Optional public address (e.g. a custom domain) for links in previews and the sitemap; defaults to the address the request came to |
| `SITE_COUNTRY` | Optional two-letter country code for Google job data; defaults to `IN` |

## Previews and search

- `api/job.js` serves `/job/<id>` as the normal app, with the job's title and details in the page's preview tags (WhatsApp, LinkedIn, Facebook) and Google for Jobs data (`JobPosting`). Closed or expired jobs answer 404 with `noindex`.
- `api/sitemap.js` (`/sitemap.xml`) lists every open job; `api/robots.js` (`/robots.txt`) keeps `/admin` out of search results.
- `.github/workflows/keep-alive.yml` loads the sitemap once a day so the free Supabase project never pauses. GitHub stops scheduled workflows after 60 days without commits; re-enable it in the Actions tab if that happens.
- If the site moves to a custom domain, update the `og:url`/`og:image` addresses in `index.html` and set `SITE_URL`.

## Credits

- [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) by Mathieu Triay, SIL Open Font License 1.1, bundled via Fontsource.

## Hosting

Deployed on Vercel's free Hobby plan, which is for non-commercial use. `vercel.json` sends every
page to the app and sets security headers. Nothing else is Vercel-specific.
