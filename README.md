# GRENADE

GRENADE is a collaborative coding practice tracker. Keep a personal problem list, share a room with friends, and see progress build over time. Problems are solved on LeetCode or CodeChef; GRENADE stores links and records progress that members mark themselves.

**Live app:** [grenade-mauve.vercel.app](https://grenade-mauve.vercel.app/)

**API health:** [grenade-api.onrender.com/api/health](https://grenade-api.onrender.com/api/health)

## Features

- Google sign-in through Supabase Auth.
- Personal problem queue and progress history.
- Private rooms with invite codes, membership controls, shared problems, and room-only contribution graphs.
- Live room chat and shared queue updates through Socket.IO.
- Usernames, profile images, animated icon choices, and an animated 3D companion.
- Scroll-driven landing page with a Three.js grenade sequence.

The landing page includes a visual mockup of a mission card. It is illustrative; GRENADE does not currently provide shared missions, leaderboards, focus sessions, challenges, achievements, or automatic verification of submissions on coding platforms.

## Technology

- **Web:** React, TypeScript, Vite, Three.js, React Three Fiber, and Socket.IO client.
- **API:** Express, TypeScript, Socket.IO, and PostgreSQL.
- **Authentication:** Supabase Auth with Google OAuth.
- **Hosting:** Vercel for the web app and Render for the API. PostgreSQL and Google sign-in are provided by the configured Supabase project.

The browser talks to the API for application data. Database credentials stay on the server. The Supabase anon key is public browser configuration; never expose a Supabase service-role key or the database connection string in a `VITE_` variable.

## Local development

Use Node.js 22 or newer. Local development addresses below are only for running the app on your own machine; the deployed app uses the public HTTPS addresses above.

1. Install dependencies from the repository root and both app folders:

   ```powershell
   npm ci
   npm ci --prefix server
   npm ci --prefix web
   ```

2. Copy the example environment files and add your Supabase project details:

   ```powershell
   Copy-Item server/.env.example server/.env
   Copy-Item web/.env.example web/.env.local
   ```

   Set `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_ANON_KEY` in `server/.env`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `web/.env.local`. Leave `VITE_API_BASE_URL` empty for local development; Vite proxies API requests to the local server. A local PostgreSQL instance is required unless you use a development database you control.

3. In Supabase Auth, enable Google sign-in and allow `http://localhost:5173/` as a local redirect URL. Configure the Google OAuth callback shown in your Supabase provider settings.

4. Apply database migrations, then start the web app and API:

   ```powershell
   npm run db:migrate
   npm run dev
   ```

The web app runs at `http://localhost:5173` and the API at `http://localhost:4000` during local development. These addresses are not used by the production deployment.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the web app and API for local development. |
| `npm run typecheck` | Type-check the web and server projects. |
| `npm run build` | Build the web app and API. Production web builds require `VITE_API_BASE_URL`. |
| `npm --prefix server test` | Build the API and run its unit tests. |
| `npm run db:migrate` | Apply unapplied database migrations in order. |

## Production deployment

The live deployment uses public HTTPS origins only:

| Service | Production URL |
| --- | --- |
| Web app | `https://grenade-mauve.vercel.app` |
| API | `https://grenade-api.onrender.com` |
| API health | `https://grenade-api.onrender.com/api/health` |

### Vercel

Set the project root directory to `web`, the build command to `npm run build`, and the output directory to `dist`. Configure these environment variables in the Vercel project:

| Variable | Value |
| --- | --- |
| `VITE_API_BASE_URL` | `https://grenade-api.onrender.com` |
| `VITE_SUPABASE_URL` | The Supabase project URL. |
| `VITE_SUPABASE_ANON_KEY` | The Supabase anon/publishable key. |

### Render

The repository includes a Render blueprint in `render.yaml`. The API service uses `server` as its root directory, `npm ci --include=dev && npm run build` as its build command, and `npm start` as its start command. The blueprint configures the free web-service plan and `/api/health` health check.

Set these environment variables on the Render service:

| Variable | Value |
| --- | --- |
| `NODE_ENV` | `production` |
| `DATABASE_URL` | The private Supabase PostgreSQL connection string. |
| `SUPABASE_URL` | The Supabase project URL. |
| `SUPABASE_ANON_KEY` | The Supabase anon/publishable key used for token verification. |
| `WEB_ORIGIN` | `https://grenade-mauve.vercel.app` |

Keep production redirects in Supabase Auth aligned with `https://grenade-mauve.vercel.app/`. Configure Google OAuth using the callback URI shown in Supabase Auth. Database migrations are not run automatically by Render; apply them with `npm run db:migrate` from a trusted environment that has the production `DATABASE_URL` configured.

The API health endpoint checks database connectivity. Render's free service may take time to wake after inactivity; hosting behavior and plan limits can change over time.

## Repository layout

```text
server/
  migrations/   PostgreSQL schema migrations
  src/          API, authentication, realtime events, and unit tests
web/
  src/          React app, styles, and Three.js scenes
  vercel.json   SPA route fallback
render.yaml     Render API service blueprint
```
