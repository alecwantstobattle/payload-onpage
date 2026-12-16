/**
 * Validation errors on the Canvas. The errors are Payload's own: the Edit view's form state marks
 * each failing field `valid: false`, and shows it once the form has been submitted. Nothing extra
 * is validated here; this only decides where on the Canvas each error is shown.
 */

import { isPath, joinPath, rowsAlongPath } from './path'

/** The most error Paths sent to the Canvas; past this, the count is still right for most Blocks. */
export const MAX_ERRORS = 500

type FieldStateLike = { passesCondition?: boolean; valid?: boolean }

/**
 * The Paths of the fields Payload shows an error for: those that failed validation once the form
 * was submitted (a save or publish), skipping fields hidden by their condition. Sorted, so the
 * same errors always give the same list.
 */
export function errorPaths(
  fields: Record<string, FieldStateLike | undefined>,
  submitted: boolean,
): string[] {
  if (!submitted) {
    return []
  }
  return Object.entries(fields)
    .filter(([, state]) => state?.valid === false && state.passesCondition !== false)
    .map(([path]) => path)
    .filter(isPath)
    .sort()
    .slice(0, MAX_ERRORS)
}

/**
 * The Block each error belongs to: the innermost Block along its Path that `hasBlock` says is on
 * the page. An error inside a nested Block shows on that Block; if the nested Block isn't on the
 * page, on the nearest parent that is. Errors outside every Block belong to none.
 *
 * Returns each Block's Path with how many errors it holds.
 */
export function errorsByBlock(
  paths: readonly string[],
  hasBlock: (path: string) => boolean,
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const path of paths) {
    const block = rowsAlongPath(path)
      .map(({ fieldPath, index }) => joinPath(fieldPath, index))
      .reverse()
      .find(hasBlock)
    if (block) {
      counts.set(block, (counts.get(block) ?? 0) + 1)
    }
  }
  return counts
}
