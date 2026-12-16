import type { ClientBlock, Labels } from 'payload'

import { BlocksDrawer, useDrawerSlug, useForm, useModal } from '@payloadcms/ui'
import React, { useCallback, useEffect, useState } from 'react'

import { joinPath } from '../path'
import type { BlocksFieldInfo, FormRows } from './formColumn'
import { useBlocksField } from './useBlocksField'

type InsertTarget = BlocksFieldInfo & { index: number; zonePath: string }

/**
 * Inserting Blocks from the Canvas: a "+" click opens Payload's own block drawer offering the
 * block types that blocks field allows, and the chosen type is added through the form's
 * `addFieldRow`, so autosave and versions run as usual. `onInserted` gets the new Block's Path,
 * its type's label and its row id, for the Placeholder and the Selection.
 */
export function useInsert({
  onInserted,
}: {
  onInserted: (args: {
    index: number
    label: string
    path: string
    rowId: string
    zonePath: string
  }) => void
}): { drawer: React.ReactNode; requestInsert: (zonePath: string, index: number) => void } {
  const { addFieldRow, getFields } = useForm()
  const { blockLabel, resolve } = useBlocksField()
  const { openModal } = useModal()
  const drawerSlug = useDrawerSlug('onpage-insert')
  const [target, setTarget] = useState<InsertTarget | null>(null)

  const requestInsert = useCallback(
    (zonePath: string, index: number) => {
      const info = resolve(zonePath)
      if (!info) {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[payload-onpage] No blocks field at "${zonePath}"; can't insert there.`)
        }
        return
      }
      const rowCount = (getFields() as FormRows)[zonePath]?.rows?.length ?? 0
      setTarget({ ...info, index: Math.min(index, rowCount), zonePath })
    },
    [getFields, resolve],
  )

  // Open the drawer once it has rendered with the new target.
  useEffect(() => {
    if (target) {
      openModal(drawerSlug)
    }
  }, [drawerSlug, openModal, target])

  const addRow = useCallback(
    (rowIndex: number, blockType?: string) => {
      if (!target || !blockType) {
        return
      }
      // Choose the row's id, so the Selection can tell when the row is in the form state.
      const id = newRowID()
      addFieldRow({
        blockType,
        path: target.zonePath,
        rowIndex,
        schemaPath: target.schemaPath,
        subFieldState: { id: { initialValue: id, valid: true, value: id } },
      })
      onInserted({
        index: rowIndex,
        label: blockLabel(target.zonePath, blockType),
        path: joinPath(target.zonePath, rowIndex),
        rowId: id,
        zonePath: target.zonePath,
      })
    },
    [addFieldRow, blockLabel, onInserted, target],
  )

  const drawer = (
    <BlocksDrawer
      addRow={addRow}
      addRowIndex={target?.index ?? 0}
      blocks={(target?.blocks ?? []) as unknown as ClientBlock[]}
      drawerSlug={drawerSlug}
      labels={
        (target?.field.labels ?? { plural: 'Blocks', singular: 'Block' }) as unknown as Labels
      }
    />
  )

  return { drawer, requestInsert }
}

/** A row id in the format Payload generates for new rows (24 hex characters, like an ObjectId). */
function newRowID(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}
