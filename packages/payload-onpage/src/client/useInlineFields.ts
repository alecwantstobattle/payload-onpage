import { useConfig, useDocumentInfo, useForm } from '@payloadcms/ui'
import { useCallback, useRef } from 'react'

import { checkInlineField, type InlineCheck } from '../inline'
import { type ConfigBlock, type ConfigField, fieldAt, type FormRows } from './formColumn'

type FieldState = { value?: unknown }

/**
 * The admin's side of Inline Fields: decides whether a Field Marker clicked on the Canvas can be
 * edited in place, and writes what the editor types into form state the way Payload's own
 * inputs do, so the Form Column follows along and autosave picks it up.
 */
export function useInlineFields({
  revealField,
}: {
  revealField: (path: string, options?: { focus?: boolean }) => void
}): {
  edit: (path: string, text: null | string) => InlineCheck
  patch: (path: string, value: string) => void
} {
  const { dispatchFields, getFields, setModified } = useForm()
  const { config, getEntityConfig } = useConfig()
  const { collectionSlug } = useDocumentInfo()
  // Only the field the admin last approved takes patches.
  const editingRef = useRef<null | string>(null)

  const check = useCallback(
    (path: string, text: null | string): InlineCheck => {
      const fields = (collectionSlug && getEntityConfig({ collectionSlug })?.fields) || []
      const blocksMap = (config.blocksMap ?? {}) as unknown as Record<string, ConfigBlock>
      const state = getFields() as Record<string, FieldState | undefined>
      const field = fieldAt(fields as ConfigField[], path, state as FormRows, blocksMap)
      if (field?.admin?.readOnly) {
        return { ok: false, reason: 'unsupported' }
      }
      return checkInlineField(text, field ? { type: field.type, value: state[path]?.value } : null)
    },
    [collectionSlug, config.blocksMap, getEntityConfig, getFields],
  )

  const edit = useCallback(
    (path: string, text: null | string) => {
      const result = check(path, text)
      editingRef.current = result.ok ? path : null
      if (result.ok) {
        // Keep the field visible in the Form Column while it's typed into on the Canvas.
        revealField(path)
      } else if (result.reason !== 'missing') {
        revealField(path, { focus: true })
      }
      return result
    },
    [check, revealField],
  )

  const patch = useCallback(
    (path: string, value: string) => {
      if (editingRef.current !== path) {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[payload-onpage] Ignored an edit to "${path}", which isn't being edited.`)
        }
        return
      }
      dispatchFields({ type: 'UPDATE', path, value })
      setModified(true)
    },
    [dispatchFields, setModified],
  )

  return { edit, patch }
}
