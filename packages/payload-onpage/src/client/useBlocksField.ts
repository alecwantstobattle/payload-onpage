import { useConfig, useDocumentInfo, useForm, useTranslation } from '@payloadcms/ui'
import { useCallback } from 'react'

import {
  type BlocksFieldInfo,
  blocksFieldAt,
  type ConfigBlock,
  type ConfigField,
  type FormRows,
  labelText,
} from './formColumn'

/**
 * Looks up blocks fields of the document being edited by Path, with the block types they allow
 * and those types' labels in the admin's language.
 */
export function useBlocksField(): {
  /** The label of `blockType` as the blocks field at `zonePath` defines it; the slug if unknown. */
  blockLabel: (zonePath: string, blockType: string) => string
  /** The blocks field at `zonePath`, or null if there isn't one. */
  resolve: (zonePath: string) => BlocksFieldInfo | null
} {
  const { getFields } = useForm()
  const { config, getEntityConfig } = useConfig()
  const { collectionSlug } = useDocumentInfo()
  const { i18n } = useTranslation()

  const resolve = useCallback(
    (zonePath: string) => {
      const fields = (collectionSlug && getEntityConfig({ collectionSlug })?.fields) || []
      const blocksMap = (config.blocksMap ?? {}) as unknown as Record<string, ConfigBlock>
      return blocksFieldAt(fields as ConfigField[], zonePath, getFields() as FormRows, blocksMap)
    },
    [collectionSlug, config.blocksMap, getEntityConfig, getFields],
  )

  const blockLabel = useCallback(
    (zonePath: string, blockType: string) => {
      const block = resolve(zonePath)?.blocks.find((b) => b.slug === blockType)
      return labelText(block?.labels?.singular, i18n.language, blockType)
    },
    [i18n.language, resolve],
  )

  return { blockLabel, resolve }
}
