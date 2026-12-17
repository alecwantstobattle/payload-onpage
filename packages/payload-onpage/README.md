# payload-onpage

On-page visual editing for [Payload CMS](https://payloadcms.com) 3. Editors work on the rendered page itself: they select Blocks, insert, move, duplicate and delete them at any nesting depth, and type straight into text. Every change goes through Payload's own form, so drafts, autosave, versions and publishing work exactly as they already do.

<!--
  TODO(release): replace this placeholder with the GIF (select, insert, move and inline editing).
  Use an absolute image URL (for example a GitHub user-attachments or raw.githubusercontent.com
  link): npm does not resolve relative image paths in READMEs.
-->

> **📽️ GIF placeholder:** a recording of selecting, inserting, moving and editing Blocks on the Canvas goes here.

<!-- TODO(release): replace with the live demo URL once the demo sandbox (#10) is deployed. -->

> **🔗 Live demo placeholder:** the link to the public demo sandbox goes here.

## What it is

Payload's Live Preview shows the page beside the form, but nothing on the page can be edited. payload-onpage replaces the Live Preview slot of the collections you enable with the **Editor Pane**: a **Canvas** that renders the document's draft on your real site, next to Payload's normal **Form Column**.

On the Canvas, editors can:

- **Select a Block** by clicking it. The **Overlay** outlines it, and the Form Column expands that Block, collapses its siblings and scrolls to it. Focusing a Block's row in the Form Column outlines it on the Canvas.
- **Insert a Block** with the "+" buttons before and after a Block, or "+ Add block" in an empty **Drop Zone**. It opens Payload's own block drawer, offering only the block types that blocks field allows, and shows a **Placeholder** until the new Block appears.
- **Move, duplicate and delete** the selected Block from its floating toolbar.
- **Type into Inline Fields**: `text` and `textarea` fields you mark with `field()`.

Your blocks stay ordinary Payload `blocks` fields and your block components stay React Server Components. The plugin only reads and writes your existing fields, so removing it leaves your data and site untouched.

## Requirements

- Payload `^3.96.0` with `@payloadcms/ui` `^3.96.0`.
- A Next.js App Router frontend **in the same app** as Payload (the setup of Payload's website template). Next.js and React ranges follow Payload's: see `peerDependencies`.
- Node `^22.23.5 || ^24.22.3 || >=26.13.1`.
- Each enabled collection has **drafts with autosave**, and its page is rendered with **Next.js draft mode** (see [Draft mode and autosave](#draft-mode-and-autosave)).

## Installation

```sh
pnpm add payload-onpage
# or: npm install payload-onpage / yarn add payload-onpage
```

## Setup in the Payload website template

These steps take a project created with `npx create-payload-app -t website` to on-page editing of the `pages` collection. Paths below are the template's; adapt them to your own project.

### 1. Turn on drafts with autosave

The Editor Pane saves every change as a draft and refreshes the Canvas after each autosave. The template's `Pages` collection already has this:

```ts
// src/collections/Pages/index.ts
export const Pages: CollectionConfig<'pages'> = {
  slug: 'pages',
  // …
  versions: {
    drafts: {
      autosave: { interval: 100 },
      schedulePublish: true,
    },
    maxPerDoc: 50,
  },
}
```

The plugin throws at startup if an enabled collection doesn't have `versions.drafts.autosave`.

### 2. Let the plugin set the Live Preview URL

In the same file, **remove** the `admin.livePreview` block (the template's `livePreview.url` that calls `generatePreviewPath`). Keep `admin.preview`, which drives the "Preview" button.

When a collection has no `livePreview.url` of its own, the plugin points Live Preview at its own endpoint, `/api/onpage/preview`. That endpoint only accepts signed-in admin users, turns on Next.js draft mode, forwards the admin's current locale as `?locale=`, and redirects to the page.

### 3. Add the plugin

```ts
// src/plugins/index.ts
import { onpage } from 'payload-onpage'

export const plugins: Plugin[] = [
  // …the template's other plugins
  onpage({
    collections: ['pages'],
    // The template serves the page with slug "home" at "/".
    path: ({ data }) => {
      if (typeof data.slug !== 'string' || !data.slug) return null
      return data.slug === 'home' ? '/' : `/${encodeURIComponent(data.slug)}`
    },
  }),
]
```

Then regenerate the admin import map so Payload can load the Editor Pane (`payload-onpage/client#EditorPane`):

```sh
pnpm payload generate:importmap
```

#### Plugin options

| Option        | Type                                                               | Description                                                                                                                             |
| ------------- | ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| `collections` | `CollectionSlug[]`                                                 | Required. The collections whose documents are edited on the page. Each must exist in your config.                                       |
| `path`        | `({ collection, data, locale, req }) => string \| null`            | The frontend path that renders a document (`data` is the draft); `null` when it has no page yet. Default: `/<slug>`.                    |
| `breakpoints` | `{ name: string; label: string; width: number; height: number }[]` | Viewport presets for the Canvas. Default: your `admin.livePreview.breakpoints`, else Desktop 1440×900, Tablet 768×1024, Mobile 375×667. |

- `path` is only used when the collection has no `admin.livePreview.url` of its own (or from the root `admin.livePreview` config). If you keep your own URL, it must turn on draft mode before showing the page.
- Breakpoint names must be unique; `responsive` and `custom` are reserved.
- An enabled collection can't replace `admin.components.views.edit.root`, since that removes the Live Preview slot the Editor Pane lives in.

### 4. Render the Bridge in draft mode

The **Bridge** connects the page to the Editor Pane. Render `<OnpageBridge />` in your frontend layout, **only when draft mode is on**:

```tsx
// src/app/(frontend)/layout.tsx
import { draftMode } from 'next/headers'
import { OnpageBridge } from 'payload-onpage/react'

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { isEnabled } = await draftMode()

  return (
    <html lang="en">
      <body>
        {/* …the template's providers, header, children and footer */}
        {isEnabled && <OnpageBridge />}
      </body>
    </html>
  )
}
```

Outside the Canvas the Bridge does nothing. Inside it, it lazy-loads the editing runtime and the Overlay, so public visitors download none of it. It only accepts messages from the admin's origin, which defaults to the page's own origin; pass `adminOrigin` if your admin is served from another origin.

The Bridge refreshes the Canvas after each save, so remove the template's `{draft && <LivePreviewListener />}` (and its import) from `src/app/(frontend)/[slug]/page.tsx`. Leave it on routes of collections you haven't enabled, such as posts.

### 5. Render blocks with `<RenderBlocks>`

Replace the body of the template's `src/blocks/RenderBlocks.tsx` with payload-onpage's `<RenderBlocks>`. It renders each Block with your component and marks it with its **Path** (`layout.2`) and its container as a **Drop Zone**, so editors can select Blocks and insert new ones. It works as a server component.

```tsx
// src/blocks/RenderBlocks.tsx
import { RenderBlocks as OnpageRenderBlocks } from 'payload-onpage/react'
import React from 'react'

import type { Page } from '@/payload-types'

import { ArchiveBlock } from '@/blocks/ArchiveBlock/Component'
import { CallToActionBlock } from '@/blocks/CallToAction/Component'
import { ContentBlock } from '@/blocks/Content/Component'
import { FormBlock } from '@/blocks/Form/Component'
import { MediaBlock } from '@/blocks/MediaBlock/Component'

const blockComponents = {
  archive: ArchiveBlock,
  content: ContentBlock,
  cta: CallToActionBlock,
  formBlock: FormBlock,
  mediaBlock: MediaBlock,
}

export const RenderBlocks: React.FC<{ blocks: Page['layout'] }> = ({ blocks }) => (
  <OnpageRenderBlocks
    blockClassName="my-16" // the template's spacing around each Block
    blockProps={{ disableInnerContainer: true }}
    blocks={blocks}
    components={blockComponents}
    path="layout" // the blocks field's name
  />
)
```

| Prop             | What it does                                                                                              |
| ---------------- | --------------------------------------------------------------------------------------------------------- |
| `blocks`         | The blocks field's value.                                                                                 |
| `path`           | The blocks field's Path: `layout` at the top level, `` `${blockPath}.columns.${i}.blocks` `` when nested. |
| `components`     | One component per block type, keyed by block slug. Server and client components both work.                |
| `blockProps`     | Extra props passed to every block component.                                                              |
| `blockClassName` | Class for the element that wraps each Block.                                                              |
| `className`      | Class for the Drop Zone element that contains the Blocks.                                                 |
| `allowedBlocks`  | Block types the field accepts, offered by "+". Defaults to the keys of `components`.                      |

The template's `FormBlock` types its props by hand rather than from `payload-types`, so you may need a cast there (`FormBlock as unknown as React.FC<FormBlockType>`).

#### Nested blocks

Each block component receives its own `blockPath`. A block that holds a blocks field renders it with another `<RenderBlocks>` and builds the nested Path from `blockPath`. Nesting can't use React context (it has to work in server components), so pass the Path on explicitly:

```tsx
import { type BlockRenderProps, RenderBlocks } from 'payload-onpage/react'

export const ColumnsBlock: React.FC<ColumnsBlockProps & BlockRenderProps> = ({
  blockPath,
  columns,
}) => (
  <div className="grid md:grid-cols-2">
    {columns?.map((column, i) => (
      <RenderBlocks
        blocks={column.blocks}
        components={{ content: ContentBlock, mediaBlock: MediaBlock }}
        key={column.id ?? i}
        path={`${blockPath}.columns.${i}.blocks`}
      />
    ))}
  </div>
)
```

### 6. Mark Inline Fields with `field()`

Spread `field()` onto the element that shows a `text` or `textarea` field, and editors can click it and type. Typing shows on the Canvas at once and goes into the form, so the Form Column follows and autosave runs.

```tsx
import { type BlockRenderProps, field } from 'payload-onpage/react'

export const CallToActionBlock: React.FC<CTABlockProps & Partial<BlockRenderProps>> = ({
  blockPath,
  heading,
  body,
}) => (
  <div>
    <h3 {...field(blockPath, 'heading')}>{heading}</h3>
    <p className="whitespace-pre-wrap" {...field(blockPath, 'body')}>
      {body}
    </p>
  </div>
)
```

- Segments are joined into the field's Path: `field(blockPath, 'columns', index, 'heading')` for a field inside an array row, `field('title')` for a field of the document itself.
- The element must contain **only the value, as a single text node**. If its text isn't the value verbatim (truncated, formatted, or with other children), or the field isn't `text` or `textarea`, clicking it focuses the field in the Form Column instead and logs a warning in development.
- In a `textarea`, Enter adds a line break; `white-space: pre-wrap` shows them. In a `text` field, Enter and Escape finish editing.
- If a segment is `null` or `undefined`, `field()` adds no marker. That's why the template's blocks take `Partial<BlockRenderProps>`: the same component rendered from rich text, outside `<RenderBlocks>`, has no `blockPath` and simply isn't editable on the page.
- The marker is an inert `data-onpage-field` attribute, safe in server components and for visitors.

## Draft mode and autosave

On-page editing relies on both, and the template already does both:

- **Autosave** (step 1): every change on the Canvas goes into the Edit view's form; autosave saves it as a draft, and the Canvas refreshes to show it.
- **Draft mode**: the Canvas loads `/api/onpage/preview`, which turns on Next.js draft mode. Your page must then fetch the **draft**, with access to unpublished documents. The template's `src/app/(frontend)/[slug]/page.tsx` does:

  ```ts
  const { isEnabled: draft } = await draftMode()

  const result = await payload.find({
    collection: 'pages',
    draft,
    overrideAccess: draft,
    where: { slug: { equals: slug } },
  })
  ```

  If you use localization, pass the `locale` query parameter the preview endpoint forwards to `payload.find` while in draft mode, so the Canvas shows the locale the admin is editing.

## Limitations

- Collections only; globals (header, footer) are edited in the admin as usual.
- Inline Fields are `text` and `textarea` only. Rich text, uploads and relationships are edited in the Form Column.
- The frontend must be a Next.js App Router app in the same app as Payload.
- No global undo: use Ctrl+Z while typing, and Payload's versions for anything else.

## Roadmap: v2, Builder Mode

v2 grows the Editor Pane into a drag-and-drop page builder, built from scratch:

- **Builder Mode**: the Editor Pane expands to full width with a **Palette | Canvas | Fields Panel** layout, still inside the Edit view's form.
- **Fields Panel**: the selected Block's fields, or the document's own fields (title, slug, SEO) when nothing is selected.
- **Palette**: the block types available to drag, with labels and thumbnails from your block config.
- **Drag and drop** from the Palette into any Drop Zone, with a drop indicator and a Placeholder on drop.
- **Undo / redo** (Ctrl+Z / Ctrl+Shift+Z) over form changes.
- No built-in style system: styling stays ordinary block fields.

Later: globals, inline rich text editing, and an "edit this page" entry point from the live site.

## License

[MIT](./LICENSE)
