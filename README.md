# JobDrop

Free job openings in one place: search, filter, apply, and share any opening with one link
instead of forwarding text and images across WhatsApp groups.

- No ads, no sign-up and no tracking. The site stores nothing about visitors.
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

The `anon` key is public by design. What protects the data is row-level security in
`schema.sql`: visitors can only read open jobs, and only admins can add or change them.

## Settings

| Variable | Purpose |
| --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_ANON_KEY` | Supabase public anon key |
| `VITE_WHATSAPP_CHANNEL_URL` | Optional WhatsApp Channel link; the banner is hidden while empty |

## Hosting

Deployed on Vercel's free Hobby plan, which is for non-commercial use. `vercel.json` sends every
page to the app and sets security headers. Nothing else is Vercel-specific.
