/**
 * Inline Fields: which marked fields can be edited by typing on the Canvas (ADR-0004). Shared by
 * the admin (which decides) and the Bridge (which explains a refusal to the developer).
 */

/** The field types that can be Inline Fields. Everything else is edited in the Form Column. */
export const INLINE_FIELD_TYPES = ['text', 'textarea'] as const

/**
 * Why a Field Marker can't be edited in place:
 * - `missing`: no field at that Path (a typo in the marker).
 * - `unsupported`: the field isn't `text` or `textarea`.
 * - `structure`: the element doesn't hold just the value's text (child elements, several text
 *   nodes, extra whitespace around it in JSX).
 * - `mismatch`: the element's text isn't the value verbatim (truncated, formatted, stale).
 * - `empty`: the value is empty, so there's no text to edit in place.
 */
export type InlineRefusal = 'empty' | 'mismatch' | 'missing' | 'structure' | 'unsupported'

export const INLINE_REFUSALS: readonly InlineRefusal[] = [
  'empty',
  'mismatch',
  'missing',
  'structure',
  'unsupported',
]

export type InlineCheck = { multiline: boolean; ok: true } | { ok: false; reason: InlineRefusal }

/**
 * Whether the element showing `text` (null: not a single text node, see `markerText`) can edit
 * the field `field` in place.
 */
export function checkInlineField(
  text: null | string,
  field: { type?: string; value: unknown } | null,
): InlineCheck {
  if (!field) {
    return { ok: false, reason: 'missing' }
  }
  if (!(INLINE_FIELD_TYPES as readonly unknown[]).includes(field.type)) {
    return { ok: false, reason: 'unsupported' }
  }
  const value = typeof field.value === 'string' ? field.value : ''
  if (value === '') {
    return { ok: false, reason: 'empty' }
  }
  if (text === null) {
    return { ok: false, reason: 'structure' }
  }
  if (text !== value) {
    return { ok: false, reason: 'mismatch' }
  }
  return { multiline: field.type === 'textarea', ok: true }
}

/** The dev-mode warning for a refusal the developer can fix in their markup, else null. */
export function refusalWarning(path: string, reason: InlineRefusal): null | string {
  const prefix = `[payload-onpage] The Field Marker for "${path}"`
  switch (reason) {
    case 'missing':
      return `${prefix} doesn't match any field. Check the Path passed to field().`
    case 'unsupported':
      return `${prefix} isn't a text or textarea field, so it's edited in the Form Column. Remove the marker to silence this.`
    case 'structure':
      return `${prefix} must contain only the field's value as text (no child elements or extra whitespace), so it's edited in the Form Column.`
    case 'mismatch':
      return `${prefix} doesn't show the field's value verbatim (truncated or formatted?), so it's edited in the Form Column.`
    case 'empty':
      return null
  }
}
