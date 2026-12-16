import { getFieldPaths } from 'payload/shared'

import { blockPathFromRowDomId, rowsAlongPath } from '../path'

/** The part of a Payload form-state row this module reads. */
export type FormRow = { blockType?: string; collapsed?: boolean; id: string; isLoading?: boolean }

/** The part of Payload's form state this module reads: field Path → its rows, if any. */
export type FormRows = Record<string, { rows?: FormRow[] } | undefined>

export type RowCollapseUpdate = {
  /** Ids of the field's collapsed rows, for Payload's per-document field preferences. */
  collapsedIDs: string[]
  fieldPath: string
  rows: FormRow[]
}

/**
 * How to reveal the Block at `path` in the Form Column: expand every row on the way to it (parent
 * Blocks, array rows) and the Block itself, and collapse the Block's siblings. Returns one update
 * per field whose rows change; fields not in the form state are skipped.
 */
export function planReveal(path: string, fields: FormRows): RowCollapseUpdate[] {
  const along = rowsAlongPath(path)
  const updates: RowCollapseUpdate[] = []
  along.forEach(({ fieldPath, index }, level) => {
    const current = fields[fieldPath]?.rows
    if (!current?.[index]) {
      return
    }
    const isTarget = level === along.length - 1
    let changed = false
    const rows = current.map((row, i) => {
      if (i !== index && !isTarget) {
        return row
      }
      // A row without `collapsed` (e.g. one just added) falls back to the field's `initCollapsed`,
      // so the state is written explicitly rather than read as expanded.
      const collapsed = i !== index
      if (row.collapsed === collapsed) {
        return row
      }
      changed = true
      return { ...row, collapsed }
    })
    if (changed) {
      updates.push({
        collapsedIDs: rows.filter((row) => row.collapsed).map((row) => row.id),
        fieldPath,
        rows,
      })
    }
  })
  return updates
}

/** Paths of the blocks fields in the form that have rows. */
export function blocksFieldPaths(fields: FormRows): string[] {
  return Object.entries(fields)
    .filter(([, field]) => field?.rows?.some((row) => typeof row.blockType === 'string'))
    .map(([path]) => path)
}

/**
 * The Block whose Form Column row contains `target` — the innermost one, for nested Blocks — or
 * null if `target` isn't inside a blocks-field row.
 */
export function blockPathAt(target: Element | null, fields: FormRows): null | string {
  const fieldPaths = blocksFieldPaths(fields)
  for (let el: Element | null = target; el; el = el.parentElement) {
    if (el.id) {
      const path = blockPathFromRowDomId(el.id, fieldPaths)
      if (path) {
        return path
      }
    }
  }
  return null
}

/** Labels as Payload's client config carries them: plain or per-language. */
export type ConfigLabel = Record<string, string> | string

/** The part of a Payload client block config this module reads. */
export type ConfigBlock = {
  fields?: ConfigField[]
  labels?: { plural?: ConfigLabel; singular?: ConfigLabel }
  slug: string
}

/** The part of a Payload client field config this module reads. */
export type ConfigField = {
  admin?: { readOnly?: boolean }
  blockReferences?: (ConfigBlock | string)[]
  blocks?: ConfigBlock[]
  fields?: ConfigField[]
  labels?: { plural?: ConfigLabel; singular?: ConfigLabel }
  name?: string
  tabs?: ConfigField[]
  type?: string
}

export type TabSwitch = {
  /** The form-state Path of the tabs field (`_index-1` for an unnamed one). */
  path: string
  tabIndex: number
}

/**
 * The tabs to switch to so the Block at `path` is mounted in the Form Column: Payload renders
 * only the active tab, and blocks fields commonly sit in one (the website template's `layout` is
 * in "Content"). Follows the document's own field structure (tabs, rows, collapsibles, groups)
 * down to the outermost blocks field on the Path; tabs inside Blocks aren't followed.
 */
export function tabsToReveal(fields: ConfigField[], path: string): TabSwitch[] {
  // Inside a blocks field, its tabs are the ones that matter; otherwise the field's own.
  const target = rowsAlongPath(path)[0]?.fieldPath ?? path
  return target
    ? (findField(fields, target, { indexPath: '', path: '', schemaPath: '' }) ?? [])
    : []
}

type Parent = { indexPath: string; path: string; schemaPath: string }

function findField(fields: ConfigField[], target: string, parent: Parent): null | TabSwitch[] {
  for (const [index, field] of fields.entries()) {
    const own = childPaths(field, index, parent)
    if (field.name) {
      if (own.path === target) {
        return []
      }
      if (field.type === 'group' && target.startsWith(`${own.path}.`) && field.fields) {
        const found = findField(field.fields, target, own)
        if (found) {
          return found
        }
      }
      continue
    }
    if (field.type === 'tabs') {
      for (const [tabIndex, tab] of (field.tabs ?? []).entries()) {
        // Same paths Payload's tab content uses for its fields.
        const found = findField(tab.fields ?? [], target, childPaths(tab, tabIndex, own))
        if (found) {
          return [{ path: own.path, tabIndex }, ...found]
        }
      }
      continue
    }
    if (field.fields) {
      const found = findField(field.fields, target, own)
      if (found) {
        return found
      }
    }
  }
  return null
}

function childPaths(field: ConfigField, index: number, parent: Parent): Parent {
  const { indexPath, path, schemaPath } = getFieldPaths({
    field: field as Parameters<typeof getFieldPaths>[0]['field'],
    index,
    parentIndexPath: parent.indexPath,
    parentPath: parent.path,
    parentSchemaPath: parent.schemaPath,
  })
  return { indexPath, path, schemaPath }
}

/** The block types a blocks field allows, resolving references the way Payload's field does. */
export function blocksOfField(
  field: ConfigField,
  blocksMap: Record<string, ConfigBlock> = {},
): ConfigBlock[] {
  if (!field.blockReferences) {
    return field.blocks ?? []
  }
  return field.blockReferences
    .map((ref) => (typeof ref === 'string' ? blocksMap[ref] : ref))
    .filter((block): block is ConfigBlock => Boolean(block))
}

export type BlocksFieldInfo = {
  /** The block types the field allows. */
  blocks: ConfigBlock[]
  field: ConfigField
  schemaPath: string
}

/**
 * The blocks field at `path` (e.g. `layout.1.columns.0.blocks`), found by walking the collection's
 * field config through tabs, rows, groups, array rows and Blocks. A Block's fields come from its
 * type, which is read from the form state's rows. Null if `path` isn't a blocks field.
 */
export function blocksFieldAt(
  fields: ConfigField[],
  path: string,
  formRows: FormRows,
  blocksMap: Record<string, ConfigBlock> = {},
): BlocksFieldInfo | null {
  const found = resolveField(
    fields,
    path,
    { indexPath: '', path: '', schemaPath: '' },
    formRows,
    blocksMap,
  )
  if (!found || found.field.type !== 'blocks') {
    return null
  }
  return { blocks: blocksOfField(found.field, blocksMap), ...found }
}

/**
 * The field at `path` (e.g. `layout.1.heading`, `hero.type`), found the same way as
 * `blocksFieldAt`. Null if there's no field there.
 */
export function fieldAt(
  fields: ConfigField[],
  path: string,
  formRows: FormRows,
  blocksMap: Record<string, ConfigBlock> = {},
): ConfigField | null {
  return (
    resolveField(fields, path, { indexPath: '', path: '', schemaPath: '' }, formRows, blocksMap)
      ?.field ?? null
  )
}

function resolveField(
  fields: ConfigField[],
  target: string,
  parent: Parent,
  formRows: FormRows,
  blocksMap: Record<string, ConfigBlock>,
): { field: ConfigField; schemaPath: string } | null {
  for (const [index, field] of fields.entries()) {
    const own = childPaths(field, index, parent)
    let found: { field: ConfigField; schemaPath: string } | null = null
    if (field.name) {
      if (own.path === target) {
        return { field, schemaPath: own.schemaPath }
      }
      if (!target.startsWith(`${own.path}.`)) {
        continue
      }
      const rowIndex = target.slice(own.path.length + 1).split('.')[0] ?? ''
      const rowPath = `${own.path}.${rowIndex}`
      if (field.type === 'group' && field.fields) {
        found = resolveField(field.fields, target, own, formRows, blocksMap)
      } else if (field.type === 'array' && /^\d+$/.test(rowIndex)) {
        found = resolveField(
          field.fields ?? [],
          target,
          { indexPath: '', path: rowPath, schemaPath: own.schemaPath },
          formRows,
          blocksMap,
        )
      } else if (field.type === 'blocks' && /^\d+$/.test(rowIndex)) {
        const blockType = formRows[own.path]?.rows?.[Number(rowIndex)]?.blockType
        const block = blocksOfField(field, blocksMap).find((b) => b.slug === blockType)
        if (block) {
          found = resolveField(
            block.fields ?? [],
            target,
            { indexPath: '', path: rowPath, schemaPath: `${own.schemaPath}.${block.slug}` },
            formRows,
            blocksMap,
          )
        }
      }
    } else if (field.type === 'tabs') {
      for (const [tabIndex, tab] of (field.tabs ?? []).entries()) {
        found = resolveField(
          tab.fields ?? [],
          target,
          childPaths(tab, tabIndex, own),
          formRows,
          blocksMap,
        )
        if (found) {
          break
        }
      }
    } else if (field.fields) {
      found = resolveField(field.fields, target, own, formRows, blocksMap)
    }
    if (found) {
      return found
    }
  }
  return null
}

/** A label in the admin's language, falling back to the first one given, then to `fallback`. */
export function labelText(label: ConfigLabel | undefined, language: string, fallback: string) {
  if (typeof label === 'string') {
    return label
  }
  return (label && (label[language] ?? Object.values(label)[0])) || fallback
}
