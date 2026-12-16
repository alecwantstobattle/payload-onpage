import type { ClientBlock, Labels } from 'payload'

import {
  BlocksDrawer,
  useConfig,
  useDocumentInfo,
  useDrawerSlug,
  useForm,
  useModal,
  useTranslation,
} from '@payloadcms/ui'
import React, { useCallback, useEffect, useState } from 'react'

import { joinPath } from '../path'
import {
  type BlocksFieldInfo,
  blocksFieldAt,
  type ConfigBlock,
  type ConfigField,
  type FormRow,
  type FormRows,
  labelText,
} from './formColumn'

type InsertTarget = BlocksFieldInfo & { index: number; zonePath: string }

/**
 * Inserting Blocks from the Canvas: a "+" click opens Payload's own block drawer offering the
 * block types that blocks field allows, and the chosen type is added through the form's
 * `addFieldRow`, so autosave and versions run as usual. `onInserted` gets the new Block's Path and
 * its type's label, for the Placeholder and the Selection.
 */
export function useInsert({
  onInserted,
}: {
  onInserted: (args: {
    index: number
    label: string
    path: string
    /** The new row as it now sits in the form state. */
    row: FormRow
    zonePath: string
  }) => void
}): { drawer: React.ReactNode; requestInsert: (zonePath: string, index: number) => void } {
  const { addFieldRow, getFields } = useForm()
  const { config, getEntityConfig } = useConfig()
  const { collectionSlug } = useDocumentInfo()
  const { i18n } = useTranslation()
  const { openModal } = useModal()
  const drawerSlug = useDrawerSlug('onpage-insert')
  const [target, setTarget] = useState<InsertTarget | null>(null)

  const blocksMap = (config.blocksMap ?? {}) as unknown as Record<string, ConfigBlock>

  const requestInsert = useCallback(
    (zonePath: string, index: number) => {
      const fields = (collectionSlug && getEntityConfig({ collectionSlug })?.fields) || []
      const formRows = getFields() as FormRows
      const info = blocksFieldAt(fields as ConfigField[], zonePath, formRows, blocksMap)
      if (!info) {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[payload-onpage] No blocks field at "${zonePath}"; can't insert there.`)
        }
        return
      }
      const rowCount = formRows[zonePath]?.rows?.length ?? 0
      setTarget({ ...info, index: Math.min(index, rowCount), zonePath })
    },
    [blocksMap, collectionSlug, getEntityConfig, getFields],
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
      // Choose the row's id so the new row can be expanded in the same tick it is added.
      const id = newRowID()
      addFieldRow({
        blockType,
        path: target.zonePath,
        rowIndex,
        schemaPath: target.schemaPath,
        subFieldState: { id: { initialValue: id, valid: true, value: id } },
      })
      const block = target.blocks.find((b) => b.slug === blockType)
      onInserted({
        index: rowIndex,
        label: labelText(block?.labels?.singular, i18n.language, blockType),
        path: joinPath(target.zonePath, rowIndex),
        row: { blockType, id, isLoading: true },
        zonePath: target.zonePath,
      })
    },
    [addFieldRow, i18n.language, onInserted, target],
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
