import type {
  CollectionConfig,
  Config,
  EditConfigWithoutRoot,
  LivePreviewConfig,
  Plugin,
} from 'payload'

import { assertValidBreakpoints, defaultBreakpoints } from './breakpoints'
import { buildPreviewURL, previewEndpoint } from './preview'
import type { OnpageOptions, OnpagePathArgs } from './types'

/** Import-map path of the component that replaces the Live Preview slot. */
export const EDITOR_PANE_COMPONENT = 'payload-onpage/client#EditorPane'

const defaultPath = ({ data }: OnpagePathArgs): null | string =>
  typeof data.slug === 'string' && data.slug ? `/${encodeURIComponent(data.slug)}` : null

function assertAutosave(collection: CollectionConfig): void {
  const drafts = typeof collection.versions === 'object' ? collection.versions.drafts : undefined
  const autosave = typeof drafts === 'object' ? drafts.autosave : undefined
  if (!autosave) {
    throw new Error(
      `payload-onpage: collection "${collection.slug}" must enable drafts with autosave ` +
        `(versions: { drafts: { autosave: true } }). The Editor Pane saves changes as drafts ` +
        `and refreshes the Canvas after each autosave.`,
    )
  }
}

/**
 * Payload plugin for on-page visual editing. For each enabled collection it replaces the Live
 * Preview slot with the Editor Pane and, unless you configured one, points Live Preview at the
 * plugin's draft-mode preview endpoint.
 */
export const onpage =
  (options: OnpageOptions): Plugin =>
  (config: Config): Config => {
    const enabled = new Set<string>(options.collections)
    const known = new Set((config.collections ?? []).map((c) => c.slug))
    for (const slug of enabled) {
      if (!known.has(slug)) {
        throw new Error(`payload-onpage: collection "${slug}" is not in your Payload config.`)
      }
    }
    if (options.breakpoints) {
      assertValidBreakpoints(options.breakpoints)
    }

    const apiRoute = config.routes?.api ?? '/api'
    const root = config.admin?.livePreview
    const path = options.path ?? defaultPath

    const enableCollection = (collection: CollectionConfig): CollectionConfig => {
      assertAutosave(collection)
      const slug = collection.slug
      const edit = collection.admin?.components?.views?.edit
      if (edit?.root) {
        throw new Error(
          `payload-onpage: collection "${slug}" replaces views.edit.root, which removes the Live ` +
            `Preview slot the Editor Pane lives in.`,
        )
      }
      const own = collection.admin?.livePreview
      const livePreview: LivePreviewConfig = { ...own } as LivePreviewConfig

      // Payload merges root and collection live preview config, so only fill what neither sets.
      const rootSetsURL = Boolean(root?.url && root.collections?.includes(slug))
      if (own?.url === undefined && !rootSetsURL) {
        livePreview.url = ({ data, locale, req }) => {
          const target = path({ collection: slug, data, locale: locale?.code || undefined, req })
          return target ? buildPreviewURL({ apiRoute, locale: locale?.code, path: target }) : null
        }
      }
      if (options.breakpoints) {
        livePreview.breakpoints = options.breakpoints
      } else if (!own?.breakpoints && !root?.breakpoints) {
        livePreview.breakpoints = defaultBreakpoints
      }

      return {
        ...collection,
        admin: {
          ...collection.admin,
          components: {
            ...collection.admin?.components,
            views: {
              ...collection.admin?.components?.views,
              edit: {
                ...edit,
                livePreview: { Component: EDITOR_PANE_COMPONENT },
              } as EditConfigWithoutRoot,
            },
          },
          livePreview,
        },
      }
    }

    return {
      ...config,
      collections: (config.collections ?? []).map((c) =>
        enabled.has(c.slug) ? enableCollection(c) : c,
      ),
      endpoints: [...(config.endpoints ?? []), previewEndpoint],
    }
  }
