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
    bucket_id text, name text);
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
