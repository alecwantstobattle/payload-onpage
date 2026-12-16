# Deploying the public demo sandbox

The demo runs as a public sandbox on Vercel, with Neon Postgres for the database and Vercel Blob for media. Visitors land in the admin already signed in as a shared `demo` user, edit pages on the Canvas, and everything resets to the seed content every night.

All of this is behind `DEMO_MODE=true`. Without it (local development, CI, the e2e suite) the demo behaves exactly as before.

## Human-only steps

Code and config are in the repo. Creating accounts and setting secrets is up to you:

- [ ] Create a Neon project and copy its **pooled** connection string.
- [ ] Create a Vercel project from this repository with **Root Directory** set to `apps/demo`.
- [ ] Create a Vercel Blob store and connect it to the project. This adds `BLOB_READ_WRITE_TOKEN`.
- [ ] Set the environment variables listed below for the Production environment.
- [ ] Deploy.
- [ ] Seed the database once by calling the reset route ([First deploy](#first-deploy)).
- [ ] Open `https://<your-domain>/admin` in a private window and check you land on the dashboard as the demo user.
- [ ] Add the public URL to the root README.

## Environment variables

| Variable                         | Required | Value                                                                                                                                   |
| -------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `DEMO_MODE`                      | yes      | `true`. Turns on everything in this document.                                                                                           |
| `DATABASE_URL`                   | yes      | Neon's pooled connection string (host contains `-pooler`), with `sslmode=require`.                                                      |
| `PAYLOAD_SECRET`                 | yes      | A long random string, e.g. from `openssl rand -hex 32`. Signs login tokens.                                                             |
| `CRON_SECRET`                    | yes      | A long random string. Vercel Cron sends it to the nightly reset; you use it to seed the first time.                                     |
| `PREVIEW_SECRET`                 | yes      | A long random string. Checked by the draft preview route.                                                                               |
| `BLOB_READ_WRITE_TOKEN`          | yes      | Added for you when you connect the Blob store. Without it, media would go to the read-only function filesystem.                         |
| `NEXT_PUBLIC_SERVER_URL`         | no       | The public URL, no trailing slash (e.g. `https://payload-onpage-demo.vercel.app`). Defaults to Vercel's production URL when left unset. |
| `DEMO_RATE_LIMIT_WRITES`         | no       | Writes allowed per client address per window. Default `300`.                                                                            |
| `DEMO_RATE_LIMIT_WINDOW_SECONDS` | no       | Length of the rate-limit window. Default `60`.                                                                                          |

## Setup

### Neon

1. Create a project (any region close to your Vercel functions; Vercel's default is Washington, D.C., `iad1`, so pick a US East region).
2. On the project dashboard, open **Connect**, turn on **Connection pooling**, and copy the connection string. Use it as `DATABASE_URL`.

You don't create tables yourself: the committed migrations in `src/migrations` run when the app starts with `DEMO_MODE=true` in production.

### Vercel

1. **Add New → Project**, import the repository.
2. Set **Root Directory** to `apps/demo`. Vercel detects the pnpm workspace and installs from the repository root.
3. Leave the build command alone: `vercel.json` sets it to build the `payload-onpage` package first, then the demo.
4. Add the environment variables above before the first deploy. The build connects to the database to pre-render pages, so `DATABASE_URL` must be set for builds too.

### Vercel Blob

1. In the project, **Storage → Create Database → Blob**, and connect it to the project.
2. Check that `BLOB_READ_WRITE_TOKEN` now appears under **Settings → Environment Variables**.

Media is uploaded only by the seed. Visitors can't upload, so the store holds the seed images and their resized copies, a few megabytes.

## First deploy

The first deploy runs the migrations and creates the `demo` user, but the database has no content. Seed it by calling the reset route once:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://<your-domain>/next/demo-reset
```

It answers `{"success":true}` after a few seconds. You can also open **Settings → Cron Jobs** in Vercel and press **Run** next to `/next/demo-reset`.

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

`vercel.json` schedules a Vercel Cron job at 04:00 UTC every day that calls `GET /next/demo-reset`. Vercel sends `Authorization: Bearer <CRON_SECRET>`; the route refuses anything else with a 401, and doesn't exist at all without `DEMO_MODE`.

The reset deletes all media through Payload (so the files leave Blob too), clears edit locks, and runs the same seed as the dashboard's seed button: pages, posts, media, categories, the contact form and the header and footer. User accounts are kept, and the demo user is recreated if it went missing. The Hobby plan allows one cron run a day, which is all this needs.

### Rate limiting

Every create, update, delete, autosave, login and password-reset request counts against a per-address limit, 300 per minute by default. Over the limit, Payload answers `429 Too Many Requests` and the admin shows the error. Reads aren't limited, and server-side work (the seed, the reset) isn't counted.

The count is held in memory in each server instance. It needs no extra service and is enough to stop one client hammering the sandbox, but each Vercel instance counts on its own, so it isn't a hard global limit. For a stricter limit, add a rate-limit rule in Vercel's Firewall as well.

The default is high because the pages collection autosaves every 100 ms while someone types.

### Media storage

`@payloadcms/storage-vercel-blob` stores media in Blob whenever `BLOB_READ_WRITE_TOKEN` is set; without it, files go to `public/media` as before. Its database fields are always added, so the schema (and the migrations) are the same in both cases.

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
