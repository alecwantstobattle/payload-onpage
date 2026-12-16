import { useConfig, useDocumentInfo, useForm } from '@payloadcms/ui'
import { useCallback, useEffect, useRef, useState } from 'react'

import { blockRow, blockRowDomId } from '../path'
import {
  blockPathAt,
  type ConfigField,
  type FormRow,
  type FormRows,
  planReveal,
  tabsToReveal,
} from './formColumn'

/** How long to keep looking for a Form Column row that is still mounting after being expanded. */
const SCROLL_TIMEOUT_MS = 3000

type SelectionSync = {
  /** The Bridge reported a click on the Canvas. */
  fromCanvas: (path: null | string) => void
  /**
   * Selects the Block at `path` after the form was restructured (insert, move, duplicate), on
   * both sides: the Canvas at once, the Form Column once `ready` says the blocks field's rows
   * reflect the change, so the reveal never acts on the old rows. Null clears the Selection.
   */
  selectAfterChange: (path: null | string, ready?: (rows: FormRow[]) => boolean) => void
  selectedPath: null | string
}

/**
 * Keeps the Selection in sync between the Canvas and the Form Column. A Block picked on the Canvas
 * is revealed in the Form Column (expanded, siblings collapsed, scrolled to); clicking or focusing
 * inside a Block's row in the Form Column shows it on the Canvas. `paneRef` is excluded from the
 * Form Column so the Editor Pane's own controls don't count.
 */
export function useSelection({
  paneRef,
  showOnCanvas,
}: {
  paneRef: React.RefObject<HTMLElement | null>
  showOnCanvas: (path: null | string, options: { reveal: boolean }) => void
}): SelectionSync {
  const { dispatchFields, getFields } = useForm()
  const { collectionSlug, setDocFieldPreferences } = useDocumentInfo()
  const { getEntityConfig } = useConfig()
  const collectionFields = (collectionSlug && getEntityConfig({ collectionSlug })?.fields) || []
  const [selectedPath, setSelectedPath] = useState<null | string>(null)
  const selectedRef = useRef<null | string>(null)
  const showRef = useRef(showOnCanvas)
  useEffect(() => {
    showRef.current = showOnCanvas
  })

  const update = (path: null | string) => {
    selectedRef.current = path
    setSelectedPath(path)
  }

  const revealInForm = useCallback(
    (path: string) => {
      const fields = getFields() as Record<
        string,
        ({ activeTab?: unknown } & FormRows[string]) | undefined
      >
      // Payload mounts only the active tab; switch to the one holding the Block.
      for (const { path: tabsPath, tabIndex } of tabsToReveal(
        collectionFields as ConfigField[],
        path,
      )) {
        if (fields[tabsPath]?.activeTab !== tabIndex) {
          dispatchFields({ type: 'UPDATE', activeTab: tabIndex, path: tabsPath })
          setDocFieldPreferences(tabsPath, { activeTab: tabIndex })
        }
      }
      for (const { collapsedIDs, fieldPath, rows } of planReveal(path, fields)) {
        dispatchFields({ type: 'SET_ROW_COLLAPSED', path: fieldPath, updatedRows: rows })
        setDocFieldPreferences(fieldPath, { collapsed: collapsedIDs })
      }
      const row = blockRow(path)
      if (!row) {
        return
      }
      // Expanded parents mount their rows over the next frames; wait for the Block's row.
      const id = blockRowDomId(row)
      const deadline = Date.now() + SCROLL_TIMEOUT_MS
      const scroll = () => {
        if (selectedRef.current !== path) {
          return
        }
        const element = document.getElementById(id)
        if (element) {
          element.scrollIntoView({ behavior: 'smooth', block: 'start' })
        } else if (Date.now() < deadline) {
          requestAnimationFrame(scroll)
        }
      }
      requestAnimationFrame(scroll)
    },
    [collectionFields, dispatchFields, getFields, setDocFieldPreferences],
  )

  const fromCanvas = useCallback(
    (path: null | string) => {
      update(path)
      if (path) {
        revealInForm(path)
      }
    },
    [revealInForm],
  )

  const selectAfterChange = useCallback(
    (path: null | string, ready: (rows: FormRow[]) => boolean = () => true) => {
      update(path)
      showRef.current(path, { reveal: true })
      const row = path ? blockRow(path) : null
      if (!path || !row) {
        return
      }
      const deadline = Date.now() + SCROLL_TIMEOUT_MS
      const revealWhenReady = () => {
        if (selectedRef.current !== path) {
          return
        }
        const rows = (getFields() as FormRows)[row.fieldPath]?.rows ?? []
        if (ready(rows)) {
          revealInForm(path)
        } else if (Date.now() < deadline) {
          requestAnimationFrame(revealWhenReady)
        }
      }
      requestAnimationFrame(revealWhenReady)
    },
    [getFields, revealInForm],
  )

  // Clicking or focusing inside a Block's row in the Form Column selects it on the Canvas.
  useEffect(() => {
    const onInteract = (event: Event) => {
      const target = event.target as Element | null
      if (!target || paneRef.current?.contains(target)) {
        return
      }
      const path = blockPathAt(target, getFields() as FormRows)
      if (path && path !== selectedRef.current) {
        update(path)
        showRef.current(path, { reveal: true })
      }
    }
    document.addEventListener('click', onInteract, true)
    document.addEventListener('focusin', onInteract, true)
    return () => {
      document.removeEventListener('click', onInteract, true)
      document.removeEventListener('focusin', onInteract, true)
    }
  }, [getFields, paneRef])

  return { fromCanvas, selectAfterChange, selectedPath }
}
