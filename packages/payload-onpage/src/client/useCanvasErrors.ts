import { useFormFields, useFormSubmitted } from '@payloadcms/ui'
import { useMemo } from 'react'

import { errorPaths } from '../errors'

/**
 * The Paths of the fields showing a validation error in the Edit view: Payload's own errors, from
 * form state, once a save or publish was attempted. Stable while the errors don't change.
 */
export function useCanvasErrors(): readonly string[] {
  const submitted = useFormSubmitted()
  // Selecting a string keeps the Editor Pane from re-rendering on every keystroke.
  const key = useFormFields(([fields]) => errorPaths(fields, submitted).join('\n'))
  return useMemo(() => (key ? key.split('\n') : []), [key])
}
