# Deploying the public demo sandbox

The demo runs as a public sandbox on Railway: one service for the app, Railway's Postgres, a volume for media, and a small cron service that resets everything to the seed content every night. Visitors land in the admin already signed in as a shared `demo` user and edit pages on the Canvas.

All of this is behind `DEMO_MODE=true`. Without it (local development, CI, the e2e suite) the demo behaves exactly as before.

## Human-only steps

Code is in the repo. Creating the project and setting secrets is up to you:

- [ ] Create a Railway project with a **Postgres** database, and turn on its public networking ([Postgres](#postgres)).
- [ ] Add the app service from this repository, with the build and start commands below ([App service](#app-service)).
- [ ] Generate a public domain for the app service.
- [ ] Attach a volume to the app service at `/app/apps/demo/public/media` ([Media volume](#media-volume)).
- [ ] Set the app's variables listed below, then deploy.
- [ ] Add the cron service ([Nightly reset](#cron-service)).
- [ ] Seed the database once ([First deploy](#first-deploy)).
- [ ] Open `https://<your-domain>/admin` in a private window and check you land on the dashboard as the demo user.
- [ ] Add the public URL to the root README.

## App variables

Set these on the app service. `${{...}}` are Railway reference variables: type them as shown and Railway fills in the values.

| Variable                         | Required | Value                                                                                                                                                                  |
| -------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DEMO_MODE`                      | yes      | `true`. Turns on everything in this document.                                                                                                                          |
| `DATABASE_URL`                   | yes      | `${{Postgres.DATABASE_URL}}`, the private connection string the running app uses.                                                                                      |
| `DATABASE_BUILD_URL`             | yes      | `${{Postgres.DATABASE_PUBLIC_URL}}`. `next build` queries the database, and Railway's private network isn't reachable during builds, so the build uses the public URL. |
| `PAYLOAD_SECRET`                 | yes      | A long random string, e.g. from `openssl rand -hex 32`. Signs login tokens.                                                                                            |
| `CRON_SECRET`                    | yes      | A long random string. The cron service sends it to the nightly reset; you use it to seed the first time.                                                               |
| `PREVIEW_SECRET`                 | yes      | A long random string. Checked by the draft preview route.                                                                                                              |
| `NEXT_PUBLIC_SERVER_URL`         | yes      | `https://${{RAILWAY_PUBLIC_DOMAIN}}`, or your custom domain, with no trailing slash. It's built into the client, so redeploy after changing it.                        |
| `RAILPACK_NODE_VERSION`          | yes      | `24`. Pins Node to a version the repo supports.                                                                                                                        |
| `DEMO_RATE_LIMIT_WRITES`         | no       | Writes allowed per client address per window. Default `300`.                                                                                                           |
| `DEMO_RATE_LIMIT_WINDOW_SECONDS` | no       | Length of the rate-limit window. Default `60`.                                                                                                                         |

## Setup

### Postgres

1. **New Project → Deploy PostgreSQL** (or **Create → Database → PostgreSQL** in an existing project). The examples here assume the service keeps its default name, `Postgres`.
2. In the Postgres service's **Settings → Networking**, turn on public networking (a TCP proxy). This adds `DATABASE_PUBLIC_URL`, which only the build uses. Railway bills egress through the proxy, but a build makes a handful of queries.

You don't create tables yourself: the committed migrations in `src/migrations` run when the app connects in production with `DEMO_MODE=true`, the first time during the build.

### App service

1. **Create → GitHub Repo**, and pick this repository. Leave **Root Directory** at the repository root: the app is a pnpm workspace, and Railpack installs it from the root.
2. In **Settings**:
   - **Custom Build Command**: `pnpm --filter payload-onpage build && pnpm --filter demo build`
   - **Custom Start Command**: `pnpm --filter demo start`
   - **Networking → Generate Domain**, so `RAILWAY_PUBLIC_DOMAIN` exists before the first build.
   - Optional **Watch Paths**, so only relevant pushes redeploy: `/apps/demo/**`, `/packages/**`, `/pnpm-lock.yaml`.
   - Keep one replica. The volume requires it, and the rate limiter counts in memory.
3. Add the [app variables](#app-variables), then deploy.

`next start` listens on the `PORT` Railway provides.

### Media volume

Media is uploaded only by the seed. Visitors can't upload, so the media folder holds the seed images and their resized copies, a few megabytes. Payload writes them to `apps/demo/public/media`. A container's filesystem is wiped on every deploy, so keep that folder on a volume: right-click the app service, **Attach Volume**, and mount it at `/app/apps/demo/public/media`.

Railpack builds the app into `/app`. If a deploy log or `railway ssh` shows the repository somewhere else, mount the volume at `<that root>/apps/demo/public/media` instead.

Without the volume, the sandbox still works, but images break after each deploy until the next nightly reset.

<a id="cron-service"></a>

### Nightly reset (cron service)

Railway runs cron jobs as services that start, do their work and exit. `railway-cron/` is a dependency-free Node script that calls the app's reset route once.

1. **Create → GitHub Repo**, the same repository again. Rename the service, e.g. `demo-reset`.
2. In **Settings**:
   - **Root Directory**: `/apps/demo/railway-cron`
   - **Cron Schedule**: `0 4 * * *` (04:00 UTC every day)
   - **Restart Policy**: Never, so a failed run waits for the next night instead of retrying in a loop.
   - **Watch Paths**: `/apps/demo/railway-cron/**`
3. **Variables**, assuming the app service is named `demo` (use its real name):
   - `DEMO_URL` = `https://${{demo.RAILWAY_PUBLIC_DOMAIN}}`
   - `CRON_SECRET` = `${{demo.CRON_SECRET}}`
   - `RAILPACK_NODE_VERSION` = `24`

Each run logs the route's answer, e.g. `GET /next/demo-reset -> 200 {"success":true}`, and exits non-zero on anything else.

## First deploy

The first deploy runs the migrations and creates the `demo` user, but the database has no content. Seed it by running the cron service once (Railway's CLI has `railway cron run`), or call the route yourself:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/next/demo-reset
```

It answers `{"success":true}` after a few seconds.

There's no admin account in production, and none is needed. If you want one, call `POST /api/users/login` with an account you created through a script; the login page itself always signs you in as the demo user.

## How it works

### The demo user and auto-login

With `DEMO_MODE=true`, `src/demo/sandbox.ts` sets Payload's `admin.autoLogin` to `demo@example.com`. Payload then treats every request without a valid login token as that user, so visitors never see a login form. The account is created on start-up with a random password nobody knows. Auto-login always uses that address, so it can never sign anyone in as another account.

What the demo user can do:

- **Pages**: create pages and edit drafts. It can't publish, unpublish or delete pages, so the public site keeps the seed content and stays intact between resets.
- **Media, categories, posts**: read only. Visitors pick images from the seeded media library; uploads, edits, deletes and new folders are refused.
- **Users, header, footer, redirects, forms, form submissions, search**: hidden from the admin. It can read only its own account and can't change it.
- **Form submissions**: it can submit the site's contact form.
- **Jobs and the dashboard seed button**: refused.

Every collection not on that short list, including ones a plugin adds later, is read-only for the demo user.

### Nightly reset

The cron service calls `GET /next/demo-reset` at 04:00 UTC every day with `Authorization: Bearer <CRON_SECRET>`. The route refuses anything else with a 401, and doesn't exist at all without `DEMO_MODE`.

The reset deletes all media through Payload (so the files leave the volume too), clears edit locks, and runs the same seed as the dashboard's seed button: pages, posts, media, categories, the contact form and the header and footer. User accounts are kept, and the demo user is recreated if it went missing.

### Rate limiting

Every create, update, delete, autosave, login and password-reset request counts against a per-address limit, 300 per minute by default. Over the limit, Payload answers `429 Too Many Requests` and the admin shows the error. Reads aren't limited, and server-side work (the seed, the reset) isn't counted.

The count is held in memory in the app's single instance, so it needs no extra service. Clients are told apart by the `X-Real-IP` header Railway's edge sets; a client-supplied `X-Forwarded-For` is only a fallback for hosts that don't set it. The count starts over when the app restarts.

The default is high because the pages collection autosaves every 100 ms while someone types.

## Changing the schema

Locally, Payload pushes schema changes straight to your database. The deployed sandbox runs migrations instead, so after changing collections, fields or blocks, create a migration and commit it:

```bash
cd apps/demo
pnpm payload migrate:create <name>
```

`migrate:create` reads the config, not the database, but it still wants `PAYLOAD_SECRET` and `DATABASE_URL` to be set; placeholder values work. If a migration is missing, the deployed app fails at start-up with a database error rather than serving a broken admin.

## Testing the sandbox locally

`pnpm test:e2e:demo` starts its own dev server with `DEMO_MODE=true` on port 3001 and checks auto-login, the access rules, the reset route's protection and the rate limit. Stop any other `pnpm dev` for this app first, since Next.js runs one dev server per app. The access rules and the rate limiter also have integration tests in `tests/int/demo-*.int.spec.ts`.

To try the sandbox by hand, add `DEMO_MODE=true` to `.env` and run `pnpm dev`. Remove it again before running the main e2e suite, which signs in with a test account.
