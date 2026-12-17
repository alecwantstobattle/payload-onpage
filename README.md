# payload-onpage

On-page visual editing for [Payload CMS](https://payloadcms.com) 3. Editors select, insert, move and edit blocks directly on the rendered page, and it all lands in Payload's normal form, drafts and versions.

<!--
  TODO(release): replace this placeholder with the GIF (select, insert, move and inline editing),
  the same one as in packages/payload-onpage/README.md.
-->

> **📽️ GIF placeholder:** a recording of selecting, inserting, moving and editing Blocks on the Canvas goes here.

<!-- TODO(release): replace with the live demo URL once the demo sandbox (#10) is deployed. -->

> **🔗 Live demo placeholder:** the link to the public demo sandbox goes here.

**Installation, setup and the v2 roadmap:** see the package README, [packages/payload-onpage/README.md](./packages/payload-onpage/README.md) (also shown on [npm](https://www.npmjs.com/package/payload-onpage)).

The design lives in [SPEC.md](./SPEC.md), with key decisions in [docs/adr/](./docs/adr/) and vocabulary in [GLOSSARY.md](./GLOSSARY.md). Progress is tracked in [GitHub Issues](https://github.com/alecwantstobattle/payload-onpage/issues).

## Repository layout

| Path                      | What it is                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------- |
| `packages/payload-onpage` | The npm package: the Payload plugin (`payload-onpage`) and the frontend Bridge (`payload-onpage/react`).    |
| `apps/demo`               | A Payload 3 + Next.js site based on Payload's website template. Dev playground, e2e target and public demo. |

## Developing locally

**Requirements:** Node `^22.23.5 || ^24.22.3 || >=26.13.1`, pnpm 9+, and a PostgreSQL database.

1. Install dependencies:

   ```sh
   pnpm install
   ```

2. Create the demo's environment file and fill in `DATABASE_URL` and the secrets:

   ```sh
   cp apps/demo/.env.example apps/demo/.env
   ```

   The database must exist; Payload creates the tables on first start in development.

3. Start the package in watch mode and the demo together:

   ```sh
   pnpm dev
   ```

4. Open http://localhost:3000/admin, create the first user, then click **Seed your database** on the dashboard to load the demo content.

### Useful scripts

| Command          | What it does                                                           |
| ---------------- | ---------------------------------------------------------------------- |
| `pnpm build`     | Builds `payload-onpage` into `packages/payload-onpage/dist`.           |
| `pnpm lint`      | Lints every workspace.                                                 |
| `pnpm typecheck` | Type-checks every workspace (run `pnpm build` first).                  |
| `pnpm test`      | Runs the package's unit tests (Vitest).                                |
| `pnpm test:e2e`  | Runs the demo's Playwright tests (starts the dev server if needed).    |
| `pnpm changeset` | Records a user-facing change to `payload-onpage` for the next release. |

## Releasing

Releases are automated with [Changesets](https://github.com/changesets/changesets) (`.github/workflows/release.yml`):

1. Every user-facing change to `payload-onpage` comes with a changeset (`pnpm changeset`).
2. On each push to `main`, the Release workflow opens or updates a **Version Packages** PR that bumps the version and writes `CHANGELOG.md` from the pending changesets.
3. Merging that PR publishes `payload-onpage` to npm (with provenance) using the `NPM_TOKEN` secret, tags `payload-onpage@<version>` and creates its GitHub release.

`apps/demo` is private and ignored by Changesets: it is never versioned or published.

## License

[MIT](./LICENSE)
