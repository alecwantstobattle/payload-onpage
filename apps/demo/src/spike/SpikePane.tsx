'use client'

/**
 * SPIKE for #2 — throwaway, never merged.
 *
 * Replaces the Live Preview slot with a pane that renders a selected Block's fields via
 * `RenderFields` while the Form Column may also mount the same paths, and drives row
 * operations (add / move / duplicate / remove) through the Edit view's form state.
 */
import type { ClientBlock, ClientField } from 'payload'
import { getFieldPaths } from 'payload/shared'
import { RenderFields, useConfig, useForm, useFormFields } from '@payloadcms/ui'
import React, { useMemo, useState } from 'react'

type Found = { field: ClientField; path: string; schemaPath: string }

/** Walk client fields with Payload's own path rules until the field at `target` is found. */
function findField(
  fields: ClientField[],
  target: string,
  parentPath: string,
  parentSchemaPath: string,
  parentIndexPath: string,
): Found | undefined {
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index]!
    const { indexPath, path, schemaPath } = getFieldPaths({
      field,
      index,
      parentIndexPath,
      parentPath,
      parentSchemaPath,
    })
    if ('name' in field && path === target) return { field, path, schemaPath }

    if (field.type === 'tabs') {
      for (let tabIndex = 0; tabIndex < field.tabs.length; tabIndex++) {
        const tab = field.tabs[tabIndex]!
        const tabPaths = getFieldPaths({
          field: { ...tab, type: 'tab' } as unknown as ClientField,
          index: tabIndex,
          parentIndexPath: indexPath,
          parentPath: path,
          parentSchemaPath: schemaPath,
        })
        const hit = findField(
          tab.fields,
          target,
          tabPaths.path,
          tabPaths.schemaPath,
          tabPaths.indexPath,
        )
        if (hit) return hit
      }
    } else if ('fields' in field && Array.isArray(field.fields)) {
      const hit = findField(field.fields, target, path, schemaPath, indexPath)
      if (hit) return hit
    }
  }
  return undefined
}

function useBlocksOf(field: ClientField): ClientBlock[] {
  const { config } = useConfig()
  return useMemo(() => {
    if (field.type !== 'blocks') return []
    const refs = (field.blockReferences ?? field.blocks) as (ClientBlock | string)[]
    return refs
      .map((b) =>
        typeof b === 'string'
          ? ((config.blocksMap as Record<string, ClientBlock> | undefined)?.[b] ?? undefined)
          : b,
      )
      .filter((b): b is ClientBlock => Boolean(b))
  }, [config.blocksMap, field])
}

const btn: React.CSSProperties = { padding: '2px 8px', marginRight: 4, cursor: 'pointer' }

function BlocksController({ found, depth }: { found: Found; depth: number }) {
  const { addFieldRow, dispatchFields, moveFieldRow, removeFieldRow, setModified } = useForm()
  const rows = useFormFields(([fields]) => fields[found.path]?.rows ?? [])
  const blocks = useBlocksOf(found.field)
  const [selected, setSelected] = useState<number | null>(null)
  const [newType, setNewType] = useState<string>(blocks[0]?.slug ?? '')

  const selectedRow = selected !== null ? rows[selected] : undefined
  const selectedBlock = selectedRow
    ? blocks.find((b) => b.slug === selectedRow.blockType)
    : undefined
  const rowPath = selected !== null ? `${found.path}.${selected}` : ''
  const blockSchemaPath = selectedBlock ? `${found.schemaPath}.${selectedBlock.slug}` : ''

  // A nested blocks field inside the selected block, if it has one.
  const nested = useMemo(() => {
    if (!selectedBlock) return undefined
    const child = selectedBlock.fields.find((f) => f.type === 'blocks')
    if (!child || !('name' in child)) return undefined
    return {
      field: child,
      path: `${rowPath}.${child.name}`,
      schemaPath: `${blockSchemaPath}.${child.name}`,
    }
  }, [blockSchemaPath, rowPath, selectedBlock])

  return (
    <div
      data-spike-controller={found.path}
      style={{ border: '1px solid #8884', padding: 8, marginLeft: depth * 12, marginTop: 8 }}
    >
      <div style={{ fontSize: 12, opacity: 0.7 }}>
        path <code>{found.path}</code> · schemaPath <code>{found.schemaPath}</code>
      </div>
      <ol style={{ paddingLeft: 20 }}>
        {rows.map((row, i) => (
          <li key={row.id} data-spike-row={`${found.path}.${i}`}>
            <button
              style={{ ...btn, fontWeight: selected === i ? 700 : 400 }}
              onClick={() => setSelected(i)}
              type="button"
            >
              {String(row.blockType)} {row.isLoading ? '(loading…)' : ''}
            </button>
            <button
              style={btn}
              disabled={i === 0}
              onClick={() => moveFieldRow({ moveFromIndex: i, moveToIndex: i - 1, path: found.path })}
              type="button"
            >
              ↑
            </button>
            <button
              style={btn}
              disabled={i === rows.length - 1}
              onClick={() => moveFieldRow({ moveFromIndex: i, moveToIndex: i + 1, path: found.path })}
              type="button"
            >
              ↓
            </button>
            <button
              style={btn}
              onClick={() => {
                dispatchFields({ type: 'DUPLICATE_ROW', path: found.path, rowIndex: i })
                setModified(true)
              }}
              type="button"
            >
              dup
            </button>
            <button
              style={btn}
              onClick={() => {
                removeFieldRow({ path: found.path, rowIndex: i })
                setSelected(null)
              }}
              type="button"
            >
              ✕
            </button>
          </li>
        ))}
      </ol>
      <select value={newType} onChange={(e) => setNewType(e.target.value)}>
        {blocks.map((b) => (
          <option key={b.slug} value={b.slug}>
            {b.slug}
          </option>
        ))}
      </select>
      <button
        style={btn}
        onClick={() =>
          addFieldRow({
            blockType: newType,
            path: found.path,
            rowIndex: rows.length,
            schemaPath: found.schemaPath,
          })
        }
        type="button"
      >
        + add at end
      </button>

      {selectedBlock && selectedRow && !selectedRow.isLoading && (
        <div data-spike-fields={rowPath} style={{ marginTop: 8 }}>
          <div style={{ fontSize: 12, opacity: 0.7 }}>
            RenderFields parentPath <code>{rowPath}</code> · parentSchemaPath{' '}
            <code>{blockSchemaPath}</code>
          </div>
          <RenderFields
            fields={selectedBlock.fields}
            forceRender
            parentIndexPath=""
            parentPath={rowPath}
            parentSchemaPath={blockSchemaPath}
            permissions={true}
          />
          {nested && <BlocksController depth={depth + 1} found={nested} />}
        </div>
      )}
    </div>
  )
}

/**
 * Candidate fix for stale Lexical editors: Payload's rich text field remounts with fresh content
 * when its `initialValue` changes and differs from what that editor last emitted. Promoting every
 * rich text value to its initialValue refreshes stale mounts and leaves the active one alone.
 */
function ResyncRichText() {
  const { dispatchFields, getFields } = useForm()
  return (
    <button
      data-spike-resync
      style={btn}
      onClick={() => {
        const fields = getFields()
        for (const [path, field] of Object.entries(fields)) {
          const v = field.value as { root?: unknown } | undefined
          if (v && typeof v === 'object' && 'root' in v) {
            dispatchFields({ type: 'UPDATE', path, initialValue: v })
          }
        }
      }}
      type="button"
    >
      resync rich text
    </button>
  )
}

export const SpikePane: React.FC = () => {
  const { getEntityConfig } = useConfig()
  const collection = getEntityConfig({ collectionSlug: 'pages' })
  const found = useMemo(
    () =>
      collection
        ? findField(collection.fields as ClientField[], 'layout', '', 'pages', '')
        : undefined,
    [collection],
  )

  return (
    <div data-spike-pane style={{ padding: 16, overflow: 'auto', height: '100%' }}>
      <h3 style={{ marginTop: 0 }}>Spike #2 — RenderFields in the Live Preview slot</h3>
      <ResyncRichText />
      {found ? <BlocksController depth={0} found={found} /> : <p>layout field not found</p>}
    </div>
  )
}
