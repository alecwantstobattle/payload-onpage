import type { CollectionSlug, Plugin } from 'payload'

export type OnpageOptions = {
  /** Slugs of the collections whose documents can be edited on the page. */
  collections: CollectionSlug[]
}

/**
 * Payload plugin for on-page visual editing.
 *
 * Currently a no-op: the Editor Pane and Bridge arrive in later milestones.
 */
export const onpage =
  (_options: OnpageOptions): Plugin =>
  (config) =>
    config
