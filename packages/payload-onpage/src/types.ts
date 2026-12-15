import type { CollectionSlug, PayloadRequest } from 'payload'

/** A viewport preset offered in the Editor Pane's toolbar. */
export type OnpageBreakpoint = {
  height: number
  label: string
  /** Unique key. `responsive` and `custom` are reserved. */
  name: string
  width: number
}

export type OnpagePathArgs = {
  collection: CollectionSlug
  /** The document as the admin currently has it (draft data). */
  data: Record<string, unknown>
  /** The admin's current locale code, when localization is enabled. */
  locale?: string
  req: PayloadRequest
}

export type OnpageOptions = {
  /**
   * Viewport presets for the Canvas. Defaults to desktop / tablet / mobile when neither these
   * options nor your `admin.livePreview.breakpoints` define any.
   */
  breakpoints?: OnpageBreakpoint[]
  /** Slugs of the collections whose documents can be edited on the page. */
  collections: CollectionSlug[]
  /**
   * The frontend path that renders a document, e.g. `/about`. Return `null` when the document
   * has no page yet. Defaults to `/<slug>`. Only used when the collection has no
   * `admin.livePreview.url` of its own.
   */
  path?: (args: OnpagePathArgs) => null | string | undefined
}
