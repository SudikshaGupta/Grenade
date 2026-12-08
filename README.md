# GRENADE

Collaborative coding accountability for people solving problems on external platforms. GRENADE stores problem links and progress; it does not host a code editor, compiler, or judge.

## Stack and current features

- React, TypeScript, Vite, Three.js, and the existing animated landing page.
- Express 5 API, TypeScript, PostgreSQL via `pg`, and Socket.IO room updates/chat.
- Supabase Auth with Google OAuth. The current UI does not implement email/password registration or login.
- Personal progress dashboard, solo problem queue, contribution calendar, streaks, profiles and avatars.
- Shared rooms with invite codes, members, shared problems, room scoped completions, contribution graph, chat, activity, and meeting links.
- Database migrations live in `server/migrations`. The API enforces room membership; public browser roles have no direct privileges on application tables.

Not implemented: daily missions, leaderboards, problem specific discussion threads, focus sessions, challenges, achievements, and weekly recaps. Do not interpret a decorative display as a working feature.

## Local setup

Requirements: Node.js 20 or newer, npm, and a Supabase project with PostgreSQL and Google sign-in configured.

1. Install dependencies at the repository root and in each package: `npm install`, `npm --prefix server install`, `npm --prefix web install`.
2. Copy `server/.env.example` to `server/.env`; set the database connection string and Supabase URL/key. Copy `web/.env.example` to `web/.env.local` and set the matching Supabase URL/key and `VITE_API_BASE_URL=http://localhost:4000`.
3. Apply migrations with `npm run db:migrate`.
4. Start both apps with `npm run dev`.

The Supabase anon/publishable key is public browser configuration, not a secret. The database connection string is private and must only be set on the backend. Never put a service role key in a `VITE_` variable.

## Commands

- `npm run dev` starts the Vite frontend and Express API.
- `npm run typecheck` checks both TypeScript projects.
- `npm run build` creates the frontend and backend production builds.
- `npm --prefix server test` builds the API and runs its automated unit tests.
- `npm run db:migrate` applies unapplied SQL migrations in order.

## Deployment configuration

The repository includes a Render blueprint (`render.yaml`) for the existing Node API and Vercel SPA fallback configuration (`web/vercel.json`). Configure Vercel with `web` as the root directory, `npm run build` as the build command, and `dist` as the output directory. Configure Render from the blueprint with `server` as the root directory, `npm ci && npm run build` as the build command, and `npm start` as the start command.

Required hosting variables:

| Variable | Set on | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | Render only | Private Supabase PostgreSQL connection string |
| `SUPABASE_URL` | Render | Supabase project URL used to verify sign-in tokens |
| `SUPABASE_ANON_KEY` | Render | Supabase public key sent to Auth for token verification |
| `WEB_ORIGIN` | Render | Comma-separated exact frontend origins allowed by API and Socket.IO CORS, including `https://` (for example, the public production alias and its deployment URL) |
| `VITE_SUPABASE_URL` | Vercel | Supabase project URL used by browser Google OAuth |
| `VITE_SUPABASE_ANON_KEY` | Vercel | Public Supabase browser key |
| `VITE_API_BASE_URL` | Vercel | Render API origin, with no trailing slash |

Keep local development redirect URLs when adding production URLs in Supabase Auth. Google OAuth's authorized origins must include the production frontend origin, and its Supabase callback must match the URI shown in the Supabase Google provider settings.

Free hosting has limits and may sleep, pause inactive projects, cap bandwidth/storage, or omit automatic backups. Confirm current provider terms and the Supabase project's backup plan before relying on it for important data. Do not enable paid billing without explicit approval.
