# demo

The development playground, end-to-end test target and public demo sandbox for `payload-onpage`.

It started as Payload's official [website template](https://github.com/payloadcms/payload/tree/main/templates/website) (MIT), version 3.96.0, and consumes the local `payload-onpage` package through the pnpm workspace. See the [root README](../../README.md) for setup.

## What the demo adds to the template

- `onpage()` in `src/plugins/index.ts`, with custom Canvas viewport presets and a `path` mapping (`home` → `/`).
- `<OnpageBridge />` in the frontend layout, rendered only in draft mode. Payload's stock `LivePreviewListener` is removed from the pages route, so the Canvas refreshes only through the Bridge. `pnpm check:bridge-bundle` (after `pnpm build`) verifies no public page references the Bridge runtime.
- The page layout renders through `<RenderBlocks>` from `payload-onpage/react` (`src/blocks/RenderBlocks.tsx`), which marks every Block and Drop Zone for the editor with no visual change for visitors.
- A `Columns` block (`src/blocks/Columns`): up to four columns, each with its own blocks field, to prove selection, inserting and editing work on nested Blocks (`layout.1.columns.0.blocks.2`).
- Inline Fields: the Call to Action and Content blocks have a plain-text `heading` and `body` (textarea) above their rich text, marked with `field()`, so they can be typed into on the Canvas. The seeded Call to Action uses them. Rich text stays in the Form Column.
- Validation errors: the Call to Action `heading` is required and at most 80 characters, so publishing a page with an empty or too-long one shows the errors on the Canvas.
- Localization (English and Spanish). Page `title` and the hero's rich text are localized; in draft mode the page reads the admin's locale from `?locale=`.

## The public demo sandbox

With `DEMO_MODE=true` the demo becomes a public sandbox: visitors are signed in as a shared `demo` user who can edit page drafts and nothing else, uploads are off, writes are rate limited, and a nightly job resets the content. Media goes to Vercel Blob when `BLOB_READ_WRITE_TOKEN` is set. See [DEPLOY.md](./DEPLOY.md) for the deployment steps, every environment variable, and how the reset and rate limit work. The code lives in `src/demo`.

## Resetting the local database

Payload pushes schema changes in development. Some changes (such as turning on localization) move columns, and the push then stops at an interactive prompt in the terminal running `pnpm dev`. Either answer it there, or reset the local database: drop and recreate it, start `pnpm dev`, create the first user, and seed from the admin dashboard.
