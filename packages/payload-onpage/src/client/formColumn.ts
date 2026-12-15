import { getFieldPaths } from 'payload/shared'

import { blockPathFromRowDomId, rowsAlongPath } from '../path'

/** The part of a Payload form-state row this module reads. */
export type FormRow = { blockType?: string; collapsed?: boolean; id: string }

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
      const collapsed = i === index ? false : isTarget ? true : Boolean(row.collapsed)
      if (collapsed === Boolean(row.collapsed)) {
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

/** The part of a Payload client field config this module reads. */
export type ConfigField = {
  fields?: ConfigField[]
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
  const target = rowsAlongPath(path)[0]?.fieldPath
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
