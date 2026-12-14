-- JobDrop database: run once in Supabase (SQL Editor > New query > paste > Run).
-- Safe to run again: it only creates what is missing and replaces the policies.
--
-- Who can do what (row-level security):
--   * Anyone: read published jobs that have not expired.
--   * Anyone: send a success story (it waits for review) and read approved stories.
--   * Anyone: share a job opening. Only admins can see shared jobs.
--   * Anyone: send feedback and vote on whether an open job was helpful. Only admins
--     can read feedback (including any contact details) and vote counts.
--   * Admins (listed in public.admins): read everything, add, edit and delete jobs,
--     upload posters, approve or delete stories, review shared jobs and feedback.
-- The browser only ever has the public "anon" key; these rules are what protect the data.

-- ---------- Admins ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
-- No policies on purpose: nobody can read or change this table through the API.
revoke all on public.admins from anon, authenticated;

-- True when the signed-in user is an admin. Runs with the owner's rights so the
-- policies below can check public.admins without exposing it.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to anon, authenticated;

-- ---------- Jobs ----------
create table if not exists public.jobs (
  id          uuid primary key default gen_random_uuid(),
  title       text not null check (char_length(title) between 2 and 140),
  company     text not null check (char_length(company) between 1 and 120),
  location    text not null default '' check (char_length(location) <= 120),
  job_type    text not null default 'full-time'
              check (job_type in ('full-time', 'part-time', 'internship', 'contract')),
  work_mode   text not null default 'onsite'
              check (work_mode in ('onsite', 'hybrid', 'remote')),
  experience  text not null default 'fresher'
              check (experience in ('fresher', '1-3', '3-5', '5+')),
  category    text not null default 'other'
              check (category in ('software', 'data', 'design', 'marketing', 'sales', 'finance',
                                  'hr', 'operations', 'support', 'engineering', 'healthcare',
                                  'education', 'other')),
  skills      text[] not null default '{}' check (cardinality(skills) <= 20),
  description text not null default '' check (char_length(description) <= 8000),
  apply_url   text check (apply_url ~ '^https://[^\s]+$' and char_length(apply_url) <= 2000),
  apply_email text check (apply_email ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$' and char_length(apply_email) <= 254),
  source_url  text check (source_url ~ '^https://[^\s]+$' and char_length(source_url) <= 2000),
  poster_path text check (char_length(poster_path) <= 200),
  last_date   date,
  -- Set by the trigger below: the last date to apply, or 30 days after posting.
  expires_on  date not null default (current_date + 30),
  status      text not null default 'published' check (status in ('published', 'closed')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  -- Every job needs some way to apply or to see the original post.
  constraint jobs_has_a_way_to_apply
    check (apply_url is not null or apply_email is not null or source_url is not null)
);

create index if not exists jobs_open_idx on public.jobs (status, expires_on, created_at desc);
create index if not exists jobs_apply_url_idx on public.jobs (apply_url);
create index if not exists jobs_source_url_idx on public.jobs (source_url);

create or replace function public.jobs_set_dates()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.created_at := now();
  else
    new.created_at := old.created_at;
  end if;
  new.expires_on := coalesce(new.last_date, (new.created_at)::date + 30);
  return new;
end;
$$;

drop trigger if exists jobs_set_dates on public.jobs;
create trigger jobs_set_dates
  before insert or update on public.jobs
  for each row execute function public.jobs_set_dates();

alter table public.jobs enable row level security;

drop policy if exists "Anyone can read open jobs" on public.jobs;
create policy "Anyone can read open jobs" on public.jobs
  for select to anon, authenticated
  using ((status = 'published' and expires_on >= current_date) or (select public.is_admin()));

drop policy if exists "Admins add jobs" on public.jobs;
create policy "Admins add jobs" on public.jobs
  for insert to authenticated
  with check ((select public.is_admin()));

drop policy if exists "Admins edit jobs" on public.jobs;
create policy "Admins edit jobs" on public.jobs
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins delete jobs" on public.jobs;
create policy "Admins delete jobs" on public.jobs
  for delete to authenticated
  using ((select public.is_admin()));

-- Visitors never write: take the write grants away as well, not just rely on the policies.
revoke insert, update, delete, truncate on public.jobs from anon;
grant select on public.jobs to anon;
grant select, insert, update, delete on public.jobs to authenticated;

-- ---------- Posters ----------
-- Public bucket: anyone can view a poster by its URL; only admins can upload,
-- replace or delete. WebP/JPEG/PNG only, at most 300 KB each.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('posters', 'posters', true, 307200, array['image/webp', 'image/jpeg', 'image/png'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload posters" on storage.objects;
create policy "Admins upload posters" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'posters' and (select public.is_admin()));

drop policy if exists "Admins replace posters" on storage.objects;
create policy "Admins replace posters" on storage.objects
  for update to authenticated
  using (bucket_id = 'posters' and (select public.is_admin()))
  with check (bucket_id = 'posters' and (select public.is_admin()));

drop policy if exists "Admins delete posters" on storage.objects;
create policy "Admins delete posters" on storage.objects
  for delete to authenticated
  using (bucket_id = 'posters' and (select public.is_admin()));

-- ---------- Success stories ----------
-- Visitors can send a story; it stays pending (invisible) until an admin approves it.
-- Only a first name is kept (or none, shown as "Anonymous"), never contact details:
-- anything that looks like an email address or a phone number is rejected.
create table if not exists public.stories (
  id         uuid primary key default gen_random_uuid(),
  first_name text check (first_name ~ '^[^0-9@\s]{1,40}$'),
  role       text check (char_length(role) between 1 and 80),
  story      text not null check (char_length(story) between 20 and 600),
  consent    boolean not null check (consent),
  status     text not null default 'pending' check (status in ('pending', 'approved')),
  created_at timestamptz not null default now(),
  constraint stories_no_contact_details check (
    concat_ws(' ', first_name, role, story) !~* '[^@\s]+@[^@\s]+\.[a-z]{2,}'
    and concat_ws(' ', first_name, role, story) !~ '(\d[\s().-]*){10,}'
  )
);

create index if not exists stories_status_idx on public.stories (status, created_at desc);

-- A flood guard: no new stories while 50 are waiting for review.
create or replace function public.stories_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.stories where status = 'pending') >= 50 then
    raise exception 'stories_full: too many stories waiting for review';
  end if;
  new.created_at := now();
  return new;
end;
$$;
revoke all on function public.stories_guard() from public;

drop trigger if exists stories_guard on public.stories;
create trigger stories_guard
  before insert on public.stories
  for each row execute function public.stories_guard();

alter table public.stories enable row level security;

drop policy if exists "Anyone can send a story" on public.stories;
create policy "Anyone can send a story" on public.stories
  for insert to anon, authenticated
  with check (status = 'pending' and consent);

drop policy if exists "Anyone can read approved stories" on public.stories;
create policy "Anyone can read approved stories" on public.stories
  for select to anon, authenticated
  using (status = 'approved' or (select public.is_admin()));

drop policy if exists "Admins review stories" on public.stories;
create policy "Admins review stories" on public.stories
  for update to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins delete stories" on public.stories;
create policy "Admins delete stories" on public.stories
  for delete to authenticated
  using ((select public.is_admin()));

-- Visitors may only fill in these four columns; only admins change the status.
revoke all on public.stories from anon, authenticated;
grant select on public.stories to anon, authenticated;
grant insert (first_name, role, story, consent) on public.stories to anon, authenticated;
grant update (status), delete on public.stories to authenticated;

-- ---------- Jobs shared by visitors ----------
-- Anyone can share an opening (a link and an optional note). Only admins can read
-- them; a shared job becomes public only when an admin publishes it as a normal job.
-- Phone numbers are refused (links are ignored when checking); emails are allowed
-- because job posts often list an HR address.

-- Optional credit on a published job: "Shared by <first name>".
alter table public.jobs add column if not exists shared_by text;
alter table public.jobs drop constraint if exists jobs_shared_by_check;
alter table public.jobs add constraint jobs_shared_by_check check (shared_by ~ '^[^0-9@\s]{1,40}$');

create table if not exists public.submissions (
  id         uuid primary key default gen_random_uuid(),
  url        text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 2000),
  note       text check (char_length(note) <= 3000),
  first_name text check (first_name ~ '^[^0-9@\s]{1,40}$'),
  credit     boolean not null default false,
  created_at timestamptz not null default now(),
  constraint submissions_no_phone_numbers
    check (regexp_replace(coalesce(note, ''), 'https?://[^\s]+', ' ', 'g') !~ '(\d[\s().-]*){10,}'),
  constraint submissions_credit_needs_a_name check (not credit or first_name is not null)
);

create index if not exists submissions_created_idx on public.submissions (created_at desc);

-- A flood guard: no new shares while 100 are waiting for review.
create or replace function public.submissions_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.submissions) >= 100 then
    raise exception 'submissions_full: too many shared jobs waiting for review';
  end if;
  new.created_at := now();
  return new;
end;
$$;
revoke all on function public.submissions_guard() from public;

drop trigger if exists submissions_guard on public.submissions;
create trigger submissions_guard
  before insert on public.submissions
  for each row execute function public.submissions_guard();

alter table public.submissions enable row level security;

drop policy if exists "Anyone can share a job" on public.submissions;
create policy "Anyone can share a job" on public.submissions
  for insert to anon, authenticated
  with check (true);

drop policy if exists "Admins read shared jobs" on public.submissions;
create policy "Admins read shared jobs" on public.submissions
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins clear shared jobs" on public.submissions;
create policy "Admins clear shared jobs" on public.submissions
  for delete to authenticated
  using ((select public.is_admin()));

-- Visitors may only fill in these four columns, and can never read the table.
revoke all on public.submissions from anon, authenticated;
grant insert (url, note, first_name, credit) on public.submissions to anon, authenticated;
grant select, delete on public.submissions to authenticated;

-- ---------- Feedback ----------
-- Private to admins. Contact details are optional: only for people who want a reply,
-- and they're deleted together with the message.
create table if not exists public.feedback (
  id         uuid primary key default gen_random_uuid(),
  rating     smallint check (rating between 1 and 5),
  kind       text not null default 'other' check (kind in ('idea', 'problem', 'praise', 'other')),
  message    text not null check (char_length(message) between 5 and 2000),
  contact    text check (
    char_length(contact) <= 254 and (
      contact ~* '^[^@\s]+@[^@\s]+\.[a-z]{2,}$'
      or (contact ~ '^\+?[0-9 ()-]+$' and char_length(regexp_replace(contact, '\D', '', 'g')) between 10 and 15)
    )
  ),
  page       text check (page ~ '^/' and char_length(page) <= 200),
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_idx on public.feedback (created_at desc);

-- A flood guard: no new feedback while 200 messages are waiting.
create or replace function public.feedback_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.feedback) >= 200 then
    raise exception 'feedback_full: too many messages waiting';
  end if;
  new.created_at := now();
  return new;
end;
$$;
revoke all on function public.feedback_guard() from public;

drop trigger if exists feedback_guard on public.feedback;
create trigger feedback_guard
  before insert on public.feedback
  for each row execute function public.feedback_guard();

alter table public.feedback enable row level security;

drop policy if exists "Anyone can send feedback" on public.feedback;
create policy "Anyone can send feedback" on public.feedback
  for insert to anon, authenticated
  with check (true);

drop policy if exists "Admins read feedback" on public.feedback;
create policy "Admins read feedback" on public.feedback
  for select to authenticated
  using ((select public.is_admin()));

drop policy if exists "Admins delete feedback" on public.feedback;
create policy "Admins delete feedback" on public.feedback
  for delete to authenticated
  using ((select public.is_admin()));

revoke all on public.feedback from anon, authenticated;
grant insert (rating, kind, message, contact, page) on public.feedback to anon, authenticated;
grant select, delete on public.feedback to authenticated;

-- ---------- "Was this job helpful?" votes ----------
-- Anonymous: only the job and the answer are kept. Votes go with the job if it's deleted.
create table if not exists public.job_votes (
  id         uuid primary key default gen_random_uuid(),
  job_id     uuid not null references public.jobs (id) on delete cascade,
  helpful    boolean not null,
  created_at timestamptz not null default now()
);

create index if not exists job_votes_job_idx on public.job_votes (job_id);

-- A flood guard: at most 2,000 votes per job.
create or replace function public.job_votes_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select count(*) from public.job_votes where job_id = new.job_id) >= 2000 then
    raise exception 'votes_full: this job has enough votes';
  end if;
  new.created_at := now();
  return new;
end;
$$;
revoke all on function public.job_votes_guard() from public;

drop trigger if exists job_votes_guard on public.job_votes;
create trigger job_votes_guard
  before insert on public.job_votes
  for each row execute function public.job_votes_guard();

alter table public.job_votes enable row level security;

-- Only open jobs can be voted on: the check sees jobs through the public read policy.
drop policy if exists "Anyone can vote on an open job" on public.job_votes;
create policy "Anyone can vote on an open job" on public.job_votes
  for insert to anon, authenticated
  with check (exists (select 1 from public.jobs j where j.id = job_id));

revoke all on public.job_votes from anon, authenticated;
grant insert (job_id, helpful) on public.job_votes to anon, authenticated;

-- Totals per job, for admins only (no one can read individual votes).
create or replace function public.job_vote_counts()
returns table (job_id uuid, up bigint, down bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.job_id, count(*) filter (where v.helpful), count(*) filter (where not v.helpful)
  from public.job_votes v
  where (select public.is_admin())
  group by v.job_id;
$$;
revoke all on function public.job_vote_counts() from public;
grant execute on function public.job_vote_counts() to authenticated;

-- ---------- Company career feeds (admin only) ----------
-- Companies whose public job boards (Greenhouse, Lever, Ashby, SmartRecruiters, CareerPuck, Workday) or
-- own careers pages ('site', read by the automatic runs only) the admin follows. The site only suggests roles from them; the admin still reviews and publishes each one.
create table if not exists public.sources (
  id uuid primary key default gen_random_uuid(),
  ats text not null,
  slug text not null check (slug ~ '^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$'),
  company text not null check (char_length(btrim(company)) between 1 and 80),
  places text[] not null default '{}' check (cardinality(places) <= 10 and array_to_string(places, ',') ~ '^[a-z ,-]*$' and char_length(array_to_string(places, ',')) <= 300),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (ats, slug)
);

-- Roles the admin chose not to post, so they aren't suggested again.
create table if not exists public.feed_skips (
  feed_key text primary key,
  created_at timestamptz not null default now()
);

-- The feed role a job was published from: hides it from suggestions, and lets the admin
-- close the job once the company takes the role down.
alter table public.jobs add column if not exists feed_key text;

-- Which boards are allowed. Named, and dropped first, so a new board only needs these lines re-run.
alter table public.sources drop constraint if exists sources_ats_check;
alter table public.sources add constraint sources_ats_check
  check (ats in ('greenhouse', 'lever', 'ashby', 'smartrecruiters', 'careerpuck', 'workday', 'site'));
alter table public.feed_skips drop constraint if exists feed_skips_feed_key_check;
alter table public.feed_skips add constraint feed_skips_feed_key_check
  check (feed_key ~ '^(greenhouse|lever|ashby|smartrecruiters|careerpuck|workday|site):[A-Za-z0-9_.-]{1,60}:[A-Za-z0-9_-]{1,80}$');
alter table public.jobs drop constraint if exists jobs_feed_key_check;
alter table public.jobs add constraint jobs_feed_key_check
  check (feed_key ~ '^(greenhouse|lever|ashby|smartrecruiters|careerpuck|workday|site):[A-Za-z0-9_.-]{1,60}:[A-Za-z0-9_-]{1,80}$');
create unique index if not exists jobs_feed_key_unique on public.jobs (feed_key);

-- A company's own careers page ('site'): its address, with the host as the slug.
alter table public.sources add column if not exists url text;
alter table public.sources drop constraint if exists sources_url_check;
alter table public.sources add constraint sources_url_check
  check (url ~ '^https://[^\s]+$' and char_length(url) <= 2000);
alter table public.sources drop constraint if exists sources_site_url_check;
alter table public.sources add constraint sources_site_url_check check (ats <> 'site' or url is not null);
-- Job pages on a careers site already read that aren't roles to save (not a job, or outside your
-- places), so the runs don't open them again. Kept by the bot through bot_site_seen().
alter table public.sources add column if not exists site_seen text[] not null default '{}';
alter table public.sources drop constraint if exists sources_site_seen_check;
alter table public.sources add constraint sources_site_seen_check check (cardinality(site_seen) <= 5000);

alter table public.sources enable row level security;
alter table public.feed_skips enable row level security;

drop policy if exists "Admins manage sources" on public.sources;
create policy "Admins manage sources" on public.sources
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

drop policy if exists "Admins manage skips" on public.feed_skips;
create policy "Admins manage skips" on public.feed_skips
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

revoke all on public.sources, public.feed_skips from anon, authenticated;
grant select, insert, update, delete on public.sources, public.feed_skips to authenticated;

-- ---------- Automatic feed runs (the "bot") ----------
-- A scheduled GitHub Action reads every followed company's job board twice a day and keeps the roles
-- in your places in feed_roles, where Admin reviews them. It signs in as a separate bot user, never
-- with the service key. The bot has no table rights of its own: it can only call the bot_* functions
-- below, which check that the caller is the bot and do one narrow thing each.
create table if not exists public.bots (
  user_id uuid primary key references auth.users (id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.bots enable row level security;
-- No policies on purpose: nobody can read or change this table through the API.
revoke all on public.bots from anon, authenticated;

create or replace function public.is_bot()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.bots where user_id = (select auth.uid()));
$$;
revoke all on function public.is_bot() from public, anon;
grant execute on function public.is_bot() to authenticated;

-- What the last automatic run found for each company, and whether its new roles publish themselves.
alter table public.sources add column if not exists auto_publish boolean not null default false;
alter table public.sources add column if not exists auto_publish_since timestamptz;
alter table public.sources add column if not exists last_run_at timestamptz;
alter table public.sources add column if not exists last_ok boolean;
alter table public.sources add column if not exists last_complete boolean;
alter table public.sources add column if not exists last_count integer;
alter table public.sources add column if not exists last_total integer;
alter table public.sources add column if not exists last_error text;
alter table public.sources drop constraint if exists sources_last_error_check;
alter table public.sources add constraint sources_last_error_check check (char_length(last_error) <= 300);

-- Switching auto-publish on starts the clock: only roles first seen after that publish themselves,
-- never the backlog that was already waiting for review.
create or replace function public.sources_auto_publish_since()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not new.auto_publish then
    new.auto_publish_since := null;
  elsif tg_op = 'INSERT' or not old.auto_publish then
    new.auto_publish_since := now();
  else
    new.auto_publish_since := old.auto_publish_since;
  end if;
  return new;
end;
$$;
drop trigger if exists sources_auto_publish_since on public.sources;
create trigger sources_auto_publish_since
  before insert or update on public.sources
  for each row execute function public.sources_auto_publish_since();

-- Roles in your places, as the last runs saw them. missed counts complete runs in a row that no
-- longer listed the role; 2 means the company took it down.
create table if not exists public.feed_roles (
  feed_key    text primary key,
  source_id   uuid not null references public.sources (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  company     text not null default '' check (char_length(company) <= 120),
  location    text not null default '' check (char_length(location) <= 200),
  remote      boolean not null default false,
  type        text not null default '' check (char_length(type) <= 60),
  url         text not null check (url ~ '^https://[^\s]+$' and char_length(url) <= 2000),
  apply_url   text check (apply_url ~ '^https://[^\s]+$' and char_length(apply_url) <= 2000),
  posted      date,
  description text not null default '' check (char_length(description) <= 8000),
  method      text not null default 'api',
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  missed      integer not null default 0
);
create index if not exists feed_roles_source_idx on public.feed_roles (source_id);
-- How a role was read: a job board's API, a careers page's job data (JSON-LD, the Google for Jobs
-- format), page rules (heading and text of a page without job data), or AI. Only api and jsonld
-- roles can publish themselves.
alter table public.feed_roles drop constraint if exists feed_roles_method_check;
alter table public.feed_roles add constraint feed_roles_method_check check (method in ('api', 'jsonld', 'page', 'ai'));
alter table public.feed_roles drop constraint if exists feed_roles_feed_key_check;
alter table public.feed_roles add constraint feed_roles_feed_key_check
  check (feed_key ~ '^(greenhouse|lever|ashby|smartrecruiters|careerpuck|workday|site):[A-Za-z0-9_.-]{1,60}:[A-Za-z0-9_-]{1,80}$');

alter table public.feed_roles enable row level security;
drop policy if exists "Admins read feed roles" on public.feed_roles;
create policy "Admins read feed roles" on public.feed_roles
  for select to authenticated
  using ((select public.is_admin()));
revoke all on public.feed_roles from anon, authenticated;
grant select on public.feed_roles to authenticated;

create or replace function public.bot_check()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_bot()) then
    raise exception 'Only the feed bot can do this.' using errcode = '42501';
  end if;
end;
$$;
revoke all on function public.bot_check() from public, anon;

-- The companies to check. For careers sites also the page address, and every job page the runs
-- already know (saved roles with their address, and pages seen before with ''), so only new ones are read.
drop function if exists public.bot_sources();
create function public.bot_sources()
returns table (id uuid, ats text, slug text, company text, places text[], url text, known jsonb)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.bot_check();
  return query
    select s.id, s.ats, s.slug, s.company, s.places, s.url,
      case when s.ats = 'site' then
        coalesce((select jsonb_object_agg(k, '') from unnest(s.site_seen) k), '{}'::jsonb)
        || coalesce((select jsonb_object_agg(f.feed_key, f.url) from public.feed_roles f where f.source_id = s.id), '{}'::jsonb)
      end
    from public.sources s where s.active order by s.company;
end;
$$;

-- Saves one company's run: its roles in your places (at most 500), and the keys of every role on
-- its board. Only a complete list moves roles towards "taken down". A failed run only records why.
create or replace function public.bot_save(p_source uuid, p_roles jsonb, p_keys text[], p_complete boolean, p_error text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefix text;
  r jsonb;
  saved integer := 0;
begin
  perform public.bot_check();
  select s.ats || ':' || s.slug || ':' into prefix from public.sources s where s.id = p_source;
  if prefix is null then
    raise exception 'Unknown company.';
  end if;
  if p_error is not null then
    update public.sources set last_run_at = now(), last_ok = false, last_error = left(p_error, 300) where id = p_source;
    return 0;
  end if;
  if jsonb_typeof(p_roles) is distinct from 'array' or jsonb_array_length(p_roles) > 500 or cardinality(p_keys) > 5000 then
    raise exception 'Too many roles.';
  end if;

  for r in select value from jsonb_array_elements(p_roles) loop
    continue when left(r->>'key', length(prefix)) is distinct from prefix; -- only this company's roles
    begin
      insert into public.feed_roles as f
        (feed_key, source_id, title, company, location, remote, type, url, apply_url, posted, description, method)
      values (
        r->>'key', p_source, left(btrim(r->>'title'), 200), left(coalesce(r->>'company', ''), 120),
        left(coalesce(r->>'location', ''), 200), coalesce((r->>'remote')::boolean, false),
        left(coalesce(r->>'type', ''), 60), r->>'url', nullif(r->>'apply_url', ''),
        case when r->>'posted' ~ '^\d{4}-\d{2}-\d{2}$' then (r->>'posted')::date end,
        left(coalesce(r->>'description', ''), 8000), coalesce(nullif(r->>'method', ''), 'api'))
      on conflict (feed_key) do update set
        title = excluded.title, company = excluded.company, location = excluded.location,
        remote = excluded.remote, type = excluded.type, url = excluded.url, apply_url = excluded.apply_url,
        posted = coalesce(excluded.posted, f.posted),
        -- keep a description already read when this run couldn't load it
        description = case when excluded.description = '' then f.description else excluded.description end,
        method = excluded.method, last_seen = now(), missed = 0
      where f.source_id = p_source;
      saved := saved + 1;
    exception when check_violation or not_null_violation or invalid_text_representation then
      null; -- a malformed role is skipped, the rest are saved
    end;
  end loop;

  if p_complete then
    update public.feed_roles set missed = missed + 1
      where source_id = p_source and not (feed_key = any (coalesce(p_keys, '{}')));
    update public.feed_roles set missed = 0
      where source_id = p_source and missed > 0 and feed_key = any (coalesce(p_keys, '{}'));
  end if;
  -- Forget roles that have been gone for two weeks.
  delete from public.feed_roles where source_id = p_source and missed >= 3 and last_seen < now() - interval '14 days';

  update public.sources set
    last_run_at = now(), last_ok = true, last_complete = p_complete, last_count = saved,
    last_total = cardinality(coalesce(p_keys, '{}')), last_error = null
  where id = p_source;
  return saved;
end;
$$;

-- Roles that publish themselves: from companies switched to auto-publish, first seen after it was
-- switched on, still listed, read from an API or job data (not page rules or AI), and not already
-- posted or skipped.
create or replace function public.bot_to_publish()
returns setof public.feed_roles
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.bot_check();
  return query
    select f.* from public.feed_roles f join public.sources s on s.id = f.source_id
    where s.active and s.auto_publish and f.first_seen >= s.auto_publish_since
      and f.missed = 0 and f.method in ('api', 'jsonld')
      and not exists (select 1 from public.feed_skips k where k.feed_key = f.feed_key)
      and not exists (select 1 from public.jobs j where j.feed_key = f.feed_key)
    order by f.first_seen
    limit 50;
end;
$$;

-- Publishes one of those roles, with the job form's fields worked out by the bot. Everything is
-- checked again here, and the jobs table's own checks apply.
create or replace function public.bot_publish(p_key text, p_job jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  perform public.bot_check();
  if not exists (select 1 from public.bot_to_publish() t where t.feed_key = p_key) then
    raise exception 'That role is not set to publish automatically.' using errcode = '42501';
  end if;
  insert into public.jobs
    (title, company, location, job_type, work_mode, experience, category, skills, description, apply_url, source_url, feed_key)
  values (
    p_job->>'title', p_job->>'company', coalesce(p_job->>'location', ''),
    coalesce(p_job->>'job_type', 'full-time'), coalesce(p_job->>'work_mode', 'onsite'),
    coalesce(p_job->>'experience', 'fresher'), coalesce(p_job->>'category', 'other'),
    coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(p_job->'skills') = 'array' then p_job->'skills' else '[]'::jsonb end)), '{}'),
    coalesce(p_job->>'description', ''), nullif(p_job->>'apply_url', ''), nullif(p_job->>'source_url', ''), p_key)
  returning id into new_id;
  return new_id;
end;
$$;

-- Closes open jobs whose role the company took down (missing from 2 complete runs in a row).
create or replace function public.bot_close_gone()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  closed integer;
begin
  perform public.bot_check();
  update public.jobs j set status = 'closed'
  from public.feed_roles f
  where f.feed_key = j.feed_key and f.missed >= 2 and j.status = 'published';
  get diagnostics closed = row_count;
  return closed;
end;
$$;

-- Remembers a careers site's job pages that were read but aren't saved roles (at most 5000).
create or replace function public.bot_site_seen(p_source uuid, p_keys text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  prefix text;
begin
  perform public.bot_check();
  select 'site:' || s.slug || ':' into prefix from public.sources s where s.id = p_source and s.ats = 'site';
  if prefix is null then
    raise exception 'Unknown careers site.';
  end if;
  if cardinality(p_keys) > 5000 then
    raise exception 'Too many pages.';
  end if;
  update public.sources set site_seen = coalesce(
    array(select distinct k from unnest(p_keys) k where left(k, length(prefix)) = prefix and k ~ '^[A-Za-z0-9_.:-]{1,160}$'),
    '{}')
  where id = p_source;
end;
$$;

revoke all on function public.bot_sources() from public, anon;
revoke all on function public.bot_site_seen(uuid, text[]) from public, anon;
revoke all on function public.bot_save(uuid, jsonb, text[], boolean, text) from public, anon;
revoke all on function public.bot_to_publish() from public, anon;
revoke all on function public.bot_publish(text, jsonb) from public, anon;
revoke all on function public.bot_close_gone() from public, anon;
grant execute on function public.bot_sources() to authenticated;
grant execute on function public.bot_site_seen(uuid, text[]) to authenticated;
grant execute on function public.bot_save(uuid, jsonb, text[], boolean, text) to authenticated;
grant execute on function public.bot_to_publish() to authenticated;
grant execute on function public.bot_publish(text, jsonb) to authenticated;
grant execute on function public.bot_close_gone() to authenticated;

-- ---------- Usage (for the admin's free-tier panel) ----------
-- Sizes and counts only; returns null for anyone who isn't an admin.
create or replace function public.admin_usage()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_admin()) then
    return null;
  end if;
  return jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'jobs_open', (select count(*) from public.jobs where status = 'published' and expires_on >= current_date),
    'jobs_closed', (select count(*) from public.jobs where status = 'closed'),
    'jobs_expired', (select count(*) from public.jobs where status = 'published' and expires_on < current_date),
    'posters', (select count(*) from storage.objects where bucket_id = 'posters'),
    'poster_bytes', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'posters'),
    'stories', (select count(*) from public.stories),
    'shares', (select count(*) from public.submissions),
    'feedback', (select count(*) from public.feedback),
    'votes', (select count(*) from public.job_votes)
  );
end;
$$;
revoke all on function public.admin_usage() from public;
grant execute on function public.admin_usage() to authenticated;

-- ---------- Make yourself the admin ----------
-- 1. In Authentication > Sign In / Providers, turn off "Allow new users to sign up",
--    so nobody else can create an account.
-- 2. In Authentication > Users, choose "Add user" and add your own email.
-- 3. Run this with that email:
--      insert into public.admins (user_id)
--      select id from auth.users where email = 'you@example.com'
--      on conflict do nothing;

-- ---------- Set up the feed bot (for the automatic runs) ----------
-- 1. In Authentication > Users, choose "Add user" > "Create new user" with an email only used for
--    this (it never receives mail, e.g. jobdrop-bot@<your domain>) and a long random password.
--    Tick "Auto Confirm User".
-- 2. Run this with that email:
--      insert into public.bots (user_id)
--      select id from auth.users where email = 'jobdrop-bot@example.com'
--      on conflict do nothing;
-- 3. In GitHub > the repository > Settings > Secrets and variables > Actions, add the secrets
--    JOBDROP_BOT_EMAIL and JOBDROP_BOT_PASSWORD, and the variables SUPABASE_URL and
--    SUPABASE_PUBLISHABLE_KEY (the same public values the website uses).
