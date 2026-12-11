# Changelog

## Unreleased

### Added
- Site shell: header, footer, home page, About page and a not-found page, with mobile-first light and dark styles.
- Database setup (`supabase/schema.sql`): jobs table, admin list, poster storage, and security rules so only the admin can add or change jobs.
- A safety notice against fake job offers that ask for money.
- CI: lint, tests and build on every pull request.
- Job list with search and filters (type, experience, location, work mode, field), kept in the URL so a filtered list can be shared.
- Job page: details, an Apply button (company link, email or the original post), Share on WhatsApp, Copy link and the original post link.
- Jobs past their last date to apply disappear by themselves.
- Admin page (`/admin`): email-link sign-in for the admin only; add, edit, close, reopen and delete jobs; paste a LinkedIn post to fill the form (with a warning about phone numbers); duplicate warning; optional hiring poster, shrunk to WebP in the browser; share right after publishing.
