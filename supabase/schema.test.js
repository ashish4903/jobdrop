// @vitest-environment node
// Runs supabase/schema.sql in a real Postgres (PGlite) with a minimal stand-in for
// Supabase's auth and storage schemas, then checks the security rules as a
// visitor, as a signed-in non-admin and as the admin.
import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');

const ADMIN = '00000000-0000-4000-8000-000000000001';
const OTHER = '00000000-0000-4000-8000-000000000002';

// The parts of a Supabase project that schema.sql relies on.
const SUPABASE_STUB = `
  create role anon nologin;
  create role authenticated nologin;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean,
    file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id uuid primary key default gen_random_uuid(),
    bucket_id text, name text, metadata jsonb);
  alter table storage.objects enable row level security;
  grant usage on schema storage, public to anon, authenticated;
  grant select, insert, update, delete on storage.objects to authenticated;
`;

let db;

// Runs fn as a visitor (no user), or as a signed-in user.
async function as(user, fn) {
  await db.exec(`set role ${user ? 'authenticated' : 'anon'}`);
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [user ?? '']);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

const job = (overrides = {}) => ({
  title: 'Frontend Developer',
  company: 'Acme',
  apply_url: 'https://acme.example/jobs/1',
  ...overrides,
});

async function insert(row) {
  const keys = Object.keys(row);
  const sql = `insert into public.jobs (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')}) returning *`;
  return (await db.query(sql, Object.values(row))).rows[0];
}

const visibleTitles = async () =>
  (await db.query('select title from public.jobs order by title')).rows.map(r => r.title);

beforeAll(async () => {
  db = new PGlite();
  await db.exec(SUPABASE_STUB);
  await db.exec(schema);
  await db.exec(schema); // running it twice must be safe
  await db.query(`insert into auth.users (id, email) values ($1, 'admin@example.com'), ($2, 'other@example.com')`, [ADMIN, OTHER]);
  await db.query('insert into public.admins (user_id) values ($1)', [ADMIN]);
}, 60000);

describe('schema.sql', () => {
  it('lets the admin add jobs and sets the expiry date', async () => {
    const row = await as(ADMIN, () => insert(job({ title: 'Open job' })));
    expect(row.status).toBe('published');
    const days = (new Date(row.expires_on) - new Date(row.created_at.toISOString().slice(0, 10))) / 86400000;
    expect(days).toBe(30);

    const dated = await as(ADMIN, () => insert(job({ title: 'Dated job', last_date: '2099-01-31' })));
    expect(dated.expires_on.toISOString().slice(0, 10)).toBe('2099-01-31');
  });

  it('shows visitors only published jobs that have not expired', async () => {
    await as(ADMIN, async () => {
      await insert(job({ title: 'Closed job', status: 'closed' }));
      await insert(job({ title: 'Expired job', last_date: '2020-01-01' }));
    });
    expect(await as(null, visibleTitles)).toEqual(['Dated job', 'Open job']);
    expect(await as(OTHER, visibleTitles)).toEqual(['Dated job', 'Open job']);
    expect(await as(ADMIN, visibleTitles)).toEqual(['Closed job', 'Dated job', 'Expired job', 'Open job']);
  });

  it('never lets a visitor write', async () => {
    await expect(as(null, () => insert(job({ title: 'Spam' })))).rejects.toThrow(/permission denied/);
    await as(null, () => db.query(`update public.jobs set title = 'Hacked'`)).catch(() => {});
    await as(null, () => db.query('delete from public.jobs')).catch(() => {});
    expect(await as(ADMIN, visibleTitles)).not.toContain('Hacked');
    expect((await as(ADMIN, visibleTitles)).length).toBe(4);
  });

  it('never lets a signed-in non-admin write', async () => {
    await expect(as(OTHER, () => insert(job({ title: 'Spam' })))).rejects.toThrow(/row-level security/);
    const updated = await as(OTHER, () => db.query(`update public.jobs set title = 'Hacked' returning id`));
    expect(updated.rows).toHaveLength(0);
    const deleted = await as(OTHER, () => db.query('delete from public.jobs returning id'));
    expect(deleted.rows).toHaveLength(0);
  });

  it('keeps the admin list private', async () => {
    await expect(as(null, () => db.query('select * from public.admins'))).rejects.toThrow(/permission denied/);
    await expect(as(OTHER, () => db.query('insert into public.admins (user_id) values ($1)', [OTHER])))
      .rejects.toThrow(/permission denied/);
  });

  it('rejects unsafe or incomplete jobs', async () => {
    const bad = [
      job({ apply_url: 'javascript:alert(1)' }),
      job({ apply_url: 'http://insecure.example' }),
      job({ apply_email: 'not-an-email' }),
      job({ title: '' }),
      job({ job_type: 'gig' }),
      job({ apply_url: null }), // no way to apply at all
    ];
    for (const row of bad) {
      await expect(as(ADMIN, () => insert(row))).rejects.toThrow(/check constraint/);
    }
  });

  it('keeps the posting date when a job is edited', async () => {
    const before = (await as(ADMIN, () => db.query(`select created_at from public.jobs where title = 'Open job'`))).rows[0];
    const after = (await as(ADMIN, () => db.query(
      `update public.jobs set title = 'Open job', created_at = '2000-01-01' where title = 'Open job' returning created_at`,
    ))).rows[0];
    expect(after.created_at).toEqual(before.created_at);
  });

  it('only lets the admin upload posters', async () => {
    const upload = () => db.query(`insert into storage.objects (bucket_id, name) values ('posters', 'a.webp')`);
    await expect(as(OTHER, upload)).rejects.toThrow(/row-level security/);
    await expect(as(ADMIN, upload)).resolves.toBeTruthy();
    const bucket = (await db.query(`select * from storage.buckets where id = 'posters'`)).rows[0];
    expect(bucket).toMatchObject({ public: true, file_size_limit: 307200 });
  });
});

describe('success stories', () => {
  const send = row => {
    const full = { story: 'Found my first analyst job here within two weeks!', consent: true, ...row };
    const keys = Object.keys(full);
    return db.query(
      `insert into public.stories (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(full),
    );
  };
  const stories = async () =>
    (await db.query('select first_name, status from public.stories order by created_at, first_name')).rows;

  it('lets a visitor send a story that waits for review', async () => {
    await as(null, () => send({ first_name: 'Priya', role: 'Data Analyst' }));
    expect(await as(null, stories)).toEqual([]); // pending is hidden
    expect(await as(OTHER, stories)).toEqual([]);
    expect(await as(ADMIN, stories)).toEqual([{ first_name: 'Priya', status: 'pending' }]);
  });

  it('never lets a visitor approve, edit or remove stories', async () => {
    await expect(as(null, () => send({ status: 'approved' }))).rejects.toThrow(/permission denied/);
    await expect(as(null, () => db.query(`update public.stories set status = 'approved'`))).rejects.toThrow(/permission denied/);
    await expect(as(null, () => db.query('delete from public.stories'))).rejects.toThrow(/permission denied/);
    const updated = await as(OTHER, () => db.query(`update public.stories set status = 'approved' returning id`));
    expect(updated.rows).toHaveLength(0);
    expect((await as(ADMIN, stories))[0].status).toBe('pending');
  });

  it('needs consent and keeps out contact details', async () => {
    const bad = [
      { consent: false },
      { story: 'Too short' },
      { first_name: 'Priya Sharma' }, // first name only
      { story: 'Thanks! Write to me at priya@example.com for tips.' },
      { story: 'Got placed, call me on +91 98765 43210 for referrals.' },
      { role: 'Analyst, 9876543210' },
    ];
    for (const row of bad) await expect(as(null, () => send(row))).rejects.toThrow(/check constraint|row-level security/);
  });

  it('shows a story to everyone once the admin approves it', async () => {
    await as(ADMIN, () => db.query(`update public.stories set status = 'approved' where first_name = 'Priya'`));
    expect(await as(null, stories)).toEqual([{ first_name: 'Priya', status: 'approved' }]);
    await as(null, () => send({}));
    expect(await as(null, stories)).toHaveLength(1);
  });

  it('stops new stories while 50 are waiting', async () => {
    const { rows: [{ n }] } = await db.query(`select count(*)::int as n from public.stories where status = 'pending'`);
    await db.query(`insert into public.stories (story, consent)
      select 'A long enough story number ' || i, true from generate_series(1, $1::int) i`, [50 - n]);
    await expect(as(null, () => send({}))).rejects.toThrow(/stories_full/);
    await as(ADMIN, () => db.query(`delete from public.stories where status = 'pending'`));
    await expect(as(null, () => send({}))).resolves.toBeTruthy();
  });
});

describe('shared jobs', () => {
  const share = row => {
    const full = { url: 'https://www.linkedin.com/posts/acme_hiring-7140123456789012345', ...row };
    const keys = Object.keys(full);
    return db.query(
      `insert into public.submissions (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(full),
    );
  };
  const count = async () => (await db.query('select count(*)::int as n from public.submissions')).rows[0].n;

  it('lets a visitor share a job that only the admin can see', async () => {
    await as(null, () => share({ note: 'Acme hiring a Data Analyst in Pune. Mail cv@acme.example', first_name: 'Priya', credit: true }));
    await expect(as(null, () => db.query('select * from public.submissions'))).rejects.toThrow(/permission denied/);
    expect((await as(OTHER, () => db.query('select * from public.submissions'))).rows).toHaveLength(0);
    const rows = (await as(ADMIN, () => db.query('select first_name, credit from public.submissions'))).rows;
    expect(rows).toEqual([{ first_name: 'Priya', credit: true }]);
  });

  it('refuses unsafe links, phone numbers and credit without a name', async () => {
    const bad = [
      { url: 'http://insecure.example/job' },
      { url: 'javascript:alert(1)' },
      { note: 'Call HR on +91 98765 43210' },
      { credit: true },
      { first_name: 'Priya Sharma' },
      { note: 'x'.repeat(3001) },
    ];
    for (const row of bad) await expect(as(null, () => share(row))).rejects.toThrow(/check constraint/);
    // Long numbers inside links are fine.
    await expect(as(null, () => share({ note: 'See https://careers.example/jobs/98765432101234' }))).resolves.toBeTruthy();
  });

  it('never lets a visitor or non-admin clear shared jobs', async () => {
    const before = await count();
    await expect(as(null, () => db.query('delete from public.submissions'))).rejects.toThrow(/permission denied/);
    await as(OTHER, () => db.query('delete from public.submissions'));
    expect(await count()).toBe(before);
    await as(ADMIN, () => db.query('delete from public.submissions'));
    expect(await count()).toBe(0);
  });

  it('stops new shares while 100 are waiting', async () => {
    await db.query(`insert into public.submissions (url) select 'https://example.com/' || i from generate_series(1, 100) i`);
    await expect(as(null, () => share({}))).rejects.toThrow(/submissions_full/);
    await db.query('delete from public.submissions');
  });

  it('credits a published job with a first name only', async () => {
    const row = await as(ADMIN, () => insert(job({ title: 'Shared job', shared_by: 'Priya' })));
    expect(row.shared_by).toBe('Priya');
    await expect(as(ADMIN, () => insert(job({ shared_by: 'Priya Sharma' })))).rejects.toThrow(/check constraint/);
  });
});

describe('feedback', () => {
  const send = row => {
    const full = { message: 'Love the site, please add Nagpur jobs!', ...row };
    const keys = Object.keys(full);
    return db.query(
      `insert into public.feedback (${keys.join(', ')}) values (${keys.map((_, i) => `$${i + 1}`).join(', ')})`,
      Object.values(full),
    );
  };
  const count = async () => (await db.query('select count(*)::int as n from public.feedback')).rows[0].n;

  it('lets a visitor send feedback that only the admin can read', async () => {
    await as(null, () => send({ rating: 5, kind: 'praise', contact: 'reader@example.com', page: '/job/abc' }));
    await as(null, () => send({ kind: 'idea', contact: '+91 98765-43210' }));
    await as(null, () => send({}));
    await expect(as(null, () => db.query('select * from public.feedback'))).rejects.toThrow(/permission denied/);
    expect((await as(OTHER, () => db.query('select * from public.feedback'))).rows).toHaveLength(0);
    const rows = (await as(ADMIN, () => db.query('select contact from public.feedback order by contact'))).rows;
    expect(rows.map(r => r.contact)).toEqual(['+91 98765-43210', 'reader@example.com', null]);
  });

  it('refuses bad ratings, kinds, contacts and pages', async () => {
    const bad = [
      { rating: 0 }, { rating: 6 }, { kind: 'spam' }, { message: 'hi' },
      { contact: 'not a contact' }, { contact: '12345' }, { contact: '1234567890123456' }, { contact: 'a@b' },
      { page: 'https://evil.example' },
    ];
    for (const row of bad) await expect(as(null, () => send(row))).rejects.toThrow(/check constraint/);
  });

  it('never lets a visitor or non-admin delete feedback', async () => {
    const before = await count();
    await expect(as(null, () => db.query('delete from public.feedback'))).rejects.toThrow(/permission denied/);
    await as(OTHER, () => db.query('delete from public.feedback'));
    expect(await count()).toBe(before);
  });

  it('stops new feedback while 200 messages are waiting', async () => {
    const n = await count();
    await db.query(`insert into public.feedback (message) select 'Message number ' || i from generate_series(1, $1::int) i`, [200 - n]);
    await expect(as(null, () => send({}))).rejects.toThrow(/feedback_full/);
    await as(ADMIN, () => db.query('delete from public.feedback'));
    expect(await count()).toBe(0);
  });
});

describe('helpful votes', () => {
  const vote = (job_id, helpful) => db.query('insert into public.job_votes (job_id, helpful) values ($1, $2)', [job_id, helpful]);
  const counts = () => db.query('select * from public.job_vote_counts()');

  it('counts votes on open jobs, for the admin only', async () => {
    const open = await as(ADMIN, () => insert(job({ title: 'Votable job' })));
    await as(null, () => vote(open.id, true));
    await as(null, () => vote(open.id, true));
    await as(OTHER, () => vote(open.id, false));
    const rows = (await as(ADMIN, counts)).rows.filter(r => r.job_id === open.id);
    expect(rows.map(r => [Number(r.up), Number(r.down)])).toEqual([[2, 1]]);
    await expect(as(null, counts)).rejects.toThrow(/permission denied/);
    expect((await as(OTHER, counts)).rows).toHaveLength(0);
    await expect(as(null, () => db.query('select * from public.job_votes'))).rejects.toThrow(/permission denied/);
  });

  it('refuses votes on closed, expired or missing jobs', async () => {
    const closed = await as(ADMIN, () => insert(job({ title: 'Closed for votes', status: 'closed' })));
    const expired = await as(ADMIN, () => insert(job({ title: 'Expired for votes', last_date: '2020-01-01' })));
    for (const id of [closed.id, expired.id]) await expect(as(null, () => vote(id, true))).rejects.toThrow(/row-level security/);
    await expect(as(null, () => vote('00000000-0000-4000-8000-00000000dead', true))).rejects.toThrow(/row-level security|foreign key/);
  });

  it('removes votes with their job', async () => {
    const gone = await as(ADMIN, () => insert(job({ title: 'Deleted with votes' })));
    await as(null, () => vote(gone.id, false));
    await as(ADMIN, () => db.query('delete from public.jobs where id = $1', [gone.id]));
    expect((await db.query('select count(*)::int as n from public.job_votes where job_id = $1', [gone.id])).rows[0].n).toBe(0);
  });
});

describe('admin usage', () => {
  const usage = async () => (await db.query('select public.admin_usage() as u')).rows[0].u;

  it('gives the admin sizes and counts, and nobody else anything', async () => {
    await db.query(`insert into storage.objects (bucket_id, name, metadata) values ('posters', 'u.webp', '{"size": 1000}')`);
    const u = await as(ADMIN, usage);
    expect(u.db_bytes).toBeGreaterThan(0);
    expect(u.poster_bytes).toBeGreaterThanOrEqual(1000);
    for (const key of ['jobs_open', 'jobs_closed', 'jobs_expired', 'posters', 'stories', 'shares', 'feedback', 'votes']) {
      expect(typeof u[key]).toBe('number');
    }
    expect(await as(OTHER, usage)).toBeNull();
    await expect(as(null, usage)).rejects.toThrow(/permission denied/);
  });
});

describe('company feeds', () => {
  const addSource = (row = {}) => db.query(
    'insert into public.sources (ats, slug, company, places) values ($1, $2, $3, $4) returning *',
    [row.ats ?? 'greenhouse', row.slug ?? 'acme', row.company ?? 'Acme', row.places ?? ['india', 'remote']],
  );
  const KEY = 'greenhouse:acme:12345';

  it('lets only the admin keep sources and skips', async () => {
    const src = (await as(ADMIN, () => addSource())).rows[0];
    expect(src.active).toBe(true);
    await as(ADMIN, () => db.query('insert into public.feed_skips (feed_key) values ($1)', [KEY]));
    expect((await as(ADMIN, () => db.query('select * from public.feed_skips'))).rows.map(r => r.feed_key)).toContain(KEY);
    for (const table of ['sources', 'feed_skips']) {
      await expect(as(null, () => db.query(`select * from public.${table}`))).rejects.toThrow(/permission denied/);
      expect((await as(OTHER, () => db.query(`select * from public.${table}`))).rows).toHaveLength(0);
    }
    await expect(as(OTHER, () => addSource({ slug: 'other' }))).rejects.toThrow(/row-level security/);
    await expect(as(null, () => addSource({ slug: 'visitor' }))).rejects.toThrow(/permission denied/);
    await as(OTHER, () => db.query('delete from public.sources'));
    expect((await as(ADMIN, () => db.query('select count(*)::int as n from public.sources'))).rows[0].n).toBe(1);
  });

  it('refuses unknown boards, bad slugs, bad places and duplicates', async () => {
    for (const bad of [{ ats: 'taleo', slug: 'x1' }, { slug: '../etc' }, { slug: 'a b' }, { slug: 'ok2', places: ['Pune'] }, { slug: 'ok3', company: ' ' }, { slug: 'acme' }]) {
      await expect(as(ADMIN, () => addSource(bad))).rejects.toThrow();
    }
    await expect(as(ADMIN, () => db.query('insert into public.feed_skips (feed_key) values ($1)', ['https://evil.example']))).rejects.toThrow(/check/);
  });

  it('accepts CareerPuck boards, skips and jobs', async () => {
    const src = (await as(ADMIN, () => addSource({ ats: 'careerpuck', slug: 'avalara', company: 'Avalara', places: ['india'] }))).rows[0];
    expect(src.ats).toBe('careerpuck');
    await as(ADMIN, () => db.query('insert into public.feed_skips (feed_key) values ($1)', ['careerpuck:avalara:2026-1']));
    const row = await as(ADMIN, () => insert(job({ title: 'From CareerPuck', feed_key: 'careerpuck:avalara:2026-17309' })));
    expect(row.feed_key).toBe('careerpuck:avalara:2026-17309');
  });

  it('accepts Workday boards, skips and jobs', async () => {
    const src = (await as(ADMIN, () => addSource({ ats: 'workday', slug: 'postman.wd108.careers', company: 'Postman', places: ['india'] }))).rows[0];
    expect(src.ats).toBe('workday');
    await as(ADMIN, () => db.query('insert into public.feed_skips (feed_key) values ($1)', ['workday:postman.wd108.careers:JR1']));
    const row = await as(ADMIN, () => insert(job({ title: 'From Workday', feed_key: 'workday:postman.wd108.careers:JR1000017' })));
    expect(row.feed_key).toBe('workday:postman.wd108.careers:JR1000017');
  });

  it('keeps one job per feed role', async () => {
    const first = await as(ADMIN, () => insert(job({ title: 'From a feed', feed_key: 'lever:acme:ad208490-4052-4f91-a57e-433f2d1e484b' })));
    expect(first.feed_key).toMatch(/^lever:/);
    await expect(as(ADMIN, () => insert(job({ title: 'Twice', feed_key: first.feed_key })))).rejects.toThrow(/unique|duplicate/);
    await expect(as(ADMIN, () => insert(job({ title: 'Bad key', feed_key: 'nope' })))).rejects.toThrow(/check/);
    await as(ADMIN, () => insert(job({ title: 'Hand-posted 1' })));
    await as(ADMIN, () => insert(job({ title: 'Hand-posted 2' })));
  });
});
