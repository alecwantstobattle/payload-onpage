import { FIELD_ATTR, fieldMarker } from '../markers'
import { joinPath } from '../path'

/**
 * Marks an element as showing a field's value, making it an Inline Field the editor can type
 * into on the Canvas. Spread it onto the element that renders the value, and nothing else:
 *
 * ```tsx
 * <h2 {...field(blockPath, 'heading')}>{heading}</h2>
 * ```
 *
 * Only `text` and `textarea` fields edit in place; for any other field, or if the element's text
 * isn't the value verbatim, clicking it focuses the field in the Form Column instead. The marker
 * is an inert data attribute, safe in Server Components and for visitors.
 *
 * A null or undefined segment means the Path isn't known (e.g. a block component rendered
 * outside `<RenderBlocks>`, with no `blockPath`), so no marker is added.
 */
export function field(
  ...segments: (null | number | string | undefined)[]
): Partial<Record<typeof FIELD_ATTR, string>> {
  if (segments.some((segment) => segment === null || segment === undefined)) {
    return {}
  }
  return fieldMarker(joinPath(...segments))
}
