import { useForm } from '@payloadcms/ui'
import { useCallback } from 'react'

import {
  type BlockOperation,
  blockRow,
  canOperate,
  joinPath,
  selectionAfterOperation,
} from '../path'
import type { FormRow, FormRows } from './formColumn'
import { useBlocksField } from './useBlocksField'

/**
 * Moving, duplicating and deleting Blocks from the Canvas's toolbar. Each runs on the form state
 * the same way Payload's own row menu does, so the Form Column updates in place and autosave and
 * versions run as usual. The Selection follows a moved or duplicated Block; a delete clears it.
 */
export function useBlockOperations({
  placeholder,
  selectAfterChange,
}: {
  /** Shows a Placeholder on the Canvas where a duplicate will render. */
  placeholder: (zonePath: string, index: number, label: string) => void
  selectAfterChange: (path: null | string, ready?: (rows: FormRow[]) => boolean) => void
}): (op: BlockOperation, path: string) => void {
  const { dispatchFields, getFields, moveFieldRow, removeFieldRow, setModified } = useForm()
  const { blockLabel } = useBlocksField()

  return useCallback(
    (op: BlockOperation, path: string) => {
      const row = blockRow(path)
      const rows = row ? ((getFields() as FormRows)[row.fieldPath]?.rows ?? []) : []
      const block = row ? rows[row.index] : undefined
      // The form is the source of truth; ignore requests made against a stale Canvas.
      if (!row || !block || !canOperate(op, row.index, rows.length)) {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[payload-onpage] Can't ${op} "${path}": no such Block in the form.`)
        }
        return
      }
      const next = selectionAfterOperation(op, path)
      switch (op) {
        case 'delete':
          removeFieldRow({ path: row.fieldPath, rowIndex: row.index })
          selectAfterChange(null)
          break
        case 'duplicate': {
          dispatchFields({ type: 'DUPLICATE_ROW', path: row.fieldPath, rowIndex: row.index })
          setModified(true)
          const label = blockLabel(row.fieldPath, block.blockType ?? '')
          placeholder(row.fieldPath, row.index + 1, label)
          selectAfterChange(next, (now) => now.length > rows.length)
          break
        }
        case 'move-down':
        case 'move-up': {
          const to = blockRow(next ?? '')?.index ?? row.index
          moveFieldRow({ moveFromIndex: row.index, moveToIndex: to, path: row.fieldPath })
          selectAfterChange(joinPath(row.fieldPath, to), (now) => now[to]?.id === block.id)
          break
        }
      }
    },
    [
      blockLabel,
      dispatchFields,
      getFields,
      moveFieldRow,
      placeholder,
      removeFieldRow,
      selectAfterChange,
      setModified,
    ],
  )
}
