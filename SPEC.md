# payload-onpage — Specification

An open-source (MIT) on-page visual editor for [Payload CMS](https://payloadcms.com) 3.x. Editors work directly on the rendered page: select blocks, add / move / duplicate / delete them, and edit text in place. v2 grows it into a Puck-style drag-and-drop page builder — built from scratch, with no dependency on Puck.

Vocabulary is defined in [GLOSSARY.md](./GLOSSARY.md). Key decisions and their reasoning live in [docs/adr/](./docs/adr/).

## Why this exists

- Payload's built-in Live Preview only _shows_ edits made in the admin form; nothing can be edited on the page itself.
- Payload's official Visual Editor is an Enterprise feature, marked "Coming Soon", with no public pricing.
- Existing community plugins for Payload 3 do inline text editing only. None offers **structural block editing on the page** — that is this project's headline feature.

## Goals and non-goals

**Goals**

- Structural block editing on the rendered page, at any nesting depth.
- Inline editing of plain text fields.
- Zero lock-in: the editor is an optional layer over ordinary Payload data.
- Server-component friendly: developers keep their blocks as React Server Components.
- A public, resettable demo sandbox suitable for a portfolio.

**Non-goals**

- Free-form design tooling (pixel positioning, arbitrary CSS, Webflow-style). Styling is ordinary block fields.
- Payload 2.x support.
- Frontends outside the Payload app (separate domains, non-React frameworks).

## Platform and requirements

- Payload **≥ 3.96** (3.x only). Version-specific touchpoints sit behind one internal adapter module so a v4 port is contained.
- Next.js App Router in the **same app** as Payload; blocks render as React components (server or client).
- Next.js, React and Node ranges follow Payload's own peer requirements.
- Enabled collections must have `versions.drafts.autosave` and `livePreview.url`. The plugin configures `livePreview.url` when absent and fails loudly at config time if autosave is missing.

## Package and repo

pnpm monorepo:

- `packages/payload-onpage` — the npm package, three entry points:
  - `payload-onpage` — the Payload plugin: `onpage({ collections: ['pages'], breakpoints?: [...], path?: ({ data }) => '/…' })` in `buildConfig`. It also adds the draft-mode preview endpoint (`/api/onpage/preview`).
  - `payload-onpage/client` — admin components loaded through Payload's import map (the Editor Pane).
  - `payload-onpage/react` — the frontend: the Bridge, `<RenderBlocks>`, and the `field()` marker helper.
- `apps/demo` — Payload 3 + Next.js site based on Payload's official website template, plus a `Columns` block to prove nesting. It is the dev playground, the e2e target, and the deployed demo.

Tooling: tsup, Vitest, Playwright, GitHub Actions CI, Changesets.

## Architecture

### Data

Pages are ordinary Payload documents with a native `blocks` field (e.g. `layout`). The editor only reads and writes existing fields — no custom JSON tree. Nesting is blocks within blocks (e.g. a `Columns` block whose columns each hold a blocks field). See [ADR-0001](./docs/adr/0001-native-payload-blocks-as-the-data-model.md).

Every editable thing is addressed by a generic **path** (`layout.2.columns.0.blocks.1.heading`), so blocks and array rows at any depth work without special cases.

Collections only; globals are out of scope.

### Admin side: the Editor Pane

The plugin replaces the `views.edit.livePreview.Component` slot, so the Editor Pane renders **inside the Edit view's `<Form>`**. Edits flow into the same form state as the normal form column; save, publish, drafts, autosave and versions behave exactly as Payload already does. See [ADR-0002](./docs/adr/0002-editor-pane-replaces-the-live-preview-slot.md).

The pane contains:

- The Canvas (iframe of the frontend in draft mode) with viewport presets (desktop / tablet / mobile / custom; configurable via plugin options).
- The Payload-facing logic: row operations via `useForm()` (`addFieldRow`, `moveFieldRow`, `removeFieldRow`, duplicate), field updates via `dispatchFields`, and posting the document event after saves so the Canvas refreshes.

Selection sync with the form column (v1's outline):

- Clicking a block on the Canvas scrolls the form column to that block, expands it, and collapses its siblings.
- Interacting with a block row in the form column highlights the block on the Canvas.

Inserting a block opens Payload's own block-selection drawer (`BlocksDrawer`, exported by `@payloadcms/ui`), offering only the types the Drop Zone's blocks field allows; the row is added with the form's `addFieldRow`, so autosave and versions run as usual.

### Frontend side: the Bridge

- A preview route handler enables Next.js `draftMode()` (behind Payload auth or a secret), forwards the admin's current locale, and redirects to the page. Data fetching uses `draft: true` when draft mode is on.
- The Bridge is inert unless it is running inside the admin iframe **and** draft mode is on. Developers render `<OnpageBridge />` only in draft mode (`{isEnabled && <OnpageBridge />}` in the frontend layout); inside the iframe it lazy-loads the Bridge runtime and all editing UI, so public visitors download none of it (checked against the production build). It accepts messages only from the configured admin origin (default: the page's own origin).
- `<RenderBlocks>` wraps each block with a Block Marker (`data-onpage-block` = Path, `data-onpage-block-type`) and its container with a Drop Zone Marker (`data-onpage-drop-zone` = blocks field path, `data-onpage-allowed` = allowed block types) — automatically, no developer work. It works as a server component, so nesting can't use React context: each block component receives its `blockPath` and passes it to any nested `<RenderBlocks path={`${blockPath}.columns.${i}.blocks`}>`. Drop Zone Markers ship in v1 even though v1 barely uses them, to avoid a breaking DOM contract later.
- Developers mark inline-editable text with `<h2 {...field(blockPath, 'heading')}>{heading}</h2>`, which emits a `data-onpage-field` Field Marker carrying the field's Path (`field('title')` outside Blocks). The element must contain only the value as a single text node, so typing edits React's own node and a refresh can still update it. A null or undefined segment (a block rendered without a `blockPath`) emits no marker. See [ADR-0004](./docs/adr/0004-explicit-field-markers.md).
- The Overlay (selection outlines, floating toolbar, "+" insert buttons, placeholders, validation badges) renders **inside the iframe in a shadow DOM**. See [ADR-0005](./docs/adr/0005-overlay-renders-inside-the-canvas.md).

### Protocol

Admin ↔ Bridge communication is a typed, versioned, runtime-validated `postMessage` message set (discriminated union: `select`, `insert`, `operation`, `placeholder`, `refresh`, `edit`, `editable`, `patch`, `errors`, …).

- Inline editing is a round trip: clicking a Field Marker sends `edit` (Path + the element's text), the admin answers `editable` (yes, with whether line breaks are allowed, or no, with a reason), and each keystroke sends `patch` with the field's whole new value. The admin only takes patches for the field it last approved.

- Connection starts with a **handshake that advertises capabilities**, not just a version number.
- Unknown message types are ignored, so new messages never break old Bridges. A v2 admin that meets a v1 Bridge hides Builder Mode instead of breaking.
- This is the seam most likely to break; it carries the bulk of the unit tests.

### Refresh model (hybrid)

See [ADR-0003](./docs/adr/0003-hybrid-refresh-model.md).

- **Inline text edits** are patched straight into the DOM by the Bridge as the editor types (instant), and written to form state via `dispatchFields` (`UPDATE` + `setModified`, as Payload's own inputs do), so the Form Column follows and autosave runs.
- **Structural changes and form-column edits** go through autosave → document event → `router.refresh()` in the Canvas (~0.5–1 s).
- While an inline field has focus, refreshes are held until blur, then applied once.
- Selection, scroll position and the selected block are tracked by **path**, never DOM node, and re-resolved after every refresh.
- Insert and duplicate show a **Placeholder** (skeleton with the block's label) immediately, replaced when the refresh lands.
- Until the refresh lands, a Drop Zone with a pending change is busy: its Paths are stale, so its Blocks can't be picked, hovered or operated on. A moved Block keeps its outline and a deleted one is dimmed.

## v1 — On-page editing

Build order:

1. **`RenderFields` spike (time-boxed, throwaway, in `apps/demo`).** Render a block's fields with `RenderFields` inside the Live Preview slot while the form column also mounts them; verify edits, row ops and autosave stay consistent. The result decides where v2's Builder Mode lives ([ADR-0006](./docs/adr/0006-builder-mode-lives-in-the-editor-pane.md)) and shapes the adapter boundary. If it passes, a "focus mode" fields panel may come earlier. **Done (#2): passed**, with one requirement — rich text editors mounted twice must be resynced (see ADR-0006).
2. Bridge + protocol + handshake.
3. Selection (Canvas ↔ form column sync).
4. Block Operations: add (via "+" and the block drawer), delete, duplicate, move up/down — at any depth, with Placeholders.
5. Inline Fields (`text` / `textarea`).

Behaviour:

- **Inline Fields:** `text` and `textarea` only. Rich text (Lexical), uploads and relationships are edited in the form column only.
- **Marker mismatch:** if a Field Marker's element text does not equal the field value verbatim (e.g. truncated or formatted), or the element holds more than one text node, the Bridge downgrades it to "click focuses the field in the form column" and logs a dev-mode warning. The same happens for markers on other field types and on read-only fields. Empty values can't be edited in place (there's no text to click) and focus the form column without a warning.
- **Typing:** plain text only (no formatting, pasted markup or drops). Enter and Escape end a `text` field; in a `textarea`, Enter adds a line break. While typing, the field's row is expanded in the form column so the editor sees the same value.
- **Validation errors** from form state are shown on the Canvas: the offending block outlined, an error-count badge, the field marker highlighted. They follow the Form Column exactly: the admin sends the Paths of fields Payload shows an error for (failed validation, once a save or publish was attempted), and the Bridge counts each one on the innermost Block on the page along its Path, so an error in a nested Block shows on that Block. Fixing a field clears its error; as in Payload, a successful autosave hides the rest until the next publish. Clicking an errored Block selects it, so the Form Column shows the message.
- **No global undo.** Native Ctrl+Z inside inline text; versions/autosave history for recovery.

### v1 definition of done

- `apps/demo` deployed publicly.
- `payload-onpage` published to npm and installable.
- README with setup steps and a GIF.
- Vitest coverage of the protocol and path logic; a few Playwright e2e flows.

## v2 — Builder Mode (Puck-style, no Puck)

- **Builder Mode** expands the Editor Pane to full width, visually hiding the form column, with a layout of **Palette | Canvas | Fields Panel** — still inside the Edit view's form ([ADR-0006](./docs/adr/0006-builder-mode-lives-in-the-editor-pane.md), confirmed by the v1 spike).
- **Fields Panel** renders the selected block's fields with `RenderFields` at its path; with nothing selected it shows the document's own non-block fields (title, slug, SEO).
- **Palette** lists block types available for drag (labels and thumbnails from Payload block config).
- **Dragging** is custom pointer-event drag owned by the admin; the Bridge hit-tests Drop Zones under forwarded coordinates and draws the drop indicator ([ADR-0007](./docs/adr/0007-custom-pointer-drag-across-the-iframe.md)).
- **Drop Zones:** every `<RenderBlocks>` is one automatically; allowed blocks come from the field config. A `Columns` block gets one zone per column for free.
- **Placeholder on drop**, then autosave → refresh.
- **No built-in style system.** Styling stays developer-defined block fields; the demo ships a reusable `appearance` field group (spacing, background, alignment) as the pattern.
- **Undo / redo** as an operation log over form-state changes (Ctrl+Z / Ctrl+Shift+Z).

## Demo sandbox

- Vercel + Neon Postgres + Vercel Blob.
- Visitors are auto-logged-in as a `demo` user who can edit pages only — no users, no settings.
- Uploads disabled; visitors pick from a pre-seeded media library.
- Database reset nightly; basic rate limiting.

## Relationship to existing projects

Two active Payload 3 community plugins overlap (`omaroubari/payloadcms-visual-editor`, `krzysztofradomski/payload-visual-editor`). They are references **by README only** — no code is read for reuse or copied ([ADR-0008](./docs/adr/0008-clean-room-relative-to-existing-plugins.md)). The public API (`field()`, `data-onpage-*`) deliberately differs from theirs.

## Deferred (beyond v2)

- Globals (header / footer) editing.
- Inline rich text (Lexical) editing on the Canvas.
- Payload v4 port (revisit once v4 is stable).
- On-site "edit mode" entry point from the live site into the Editor Pane.
