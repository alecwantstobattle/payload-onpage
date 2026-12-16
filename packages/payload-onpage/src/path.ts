/**
 * Paths address Blocks and fields within a document, counting through every level of nesting:
 * `layout.2.columns.0.blocks.1`. A numeric segment is a row index into the array or blocks field
 * named by everything before it.
 */

const SEGMENT = /^[A-Za-z0-9_$-]+$/
const MAX_PATH_LENGTH = 512

/** True for a well-formed Path: dot-separated, non-empty segments, not absurdly long. */
export function isPath(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= MAX_PATH_LENGTH &&
    value.split('.').every((segment) => SEGMENT.test(segment))
  )
}

/** Joins segments into a Path, skipping empty ones: `joinPath('layout', 2, 'columns')`. */
export function joinPath(...segments: (null | number | string | undefined)[]): string {
  return segments
    .filter((s): s is number | string => s !== null && s !== undefined && s !== '')
    .join('.')
}

/** One row of an array or blocks field: the field's Path and the row's index within it. */
export type RowRef = { fieldPath: string; index: number }

const isIndex = (segment: string) => /^\d+$/.test(segment)

/**
 * The rows a Path passes through, outermost first. For a Block's Path the last entry is the Block
 * itself; the earlier ones are the rows that contain it (parent Blocks, array rows).
 *
 * `layout.2.columns.0.blocks.1` → `layout`[2], `layout.2.columns`[0], `layout.2.columns.0.blocks`[1]
 */
export function rowsAlongPath(path: string): RowRef[] {
  const segments = path.split('.')
  const rows: RowRef[] = []
  segments.forEach((segment, i) => {
    if (i > 0 && isIndex(segment)) {
      rows.push({ fieldPath: segments.slice(0, i).join('.'), index: Number(segment) })
    }
  })
  return rows
}

/** The row a Block's Path points at, or null if the Path doesn't end in a row index. */
export function blockRow(path: string): null | RowRef {
  const segments = path.split('.')
  const last = segments.at(-1)
  if (segments.length < 2 || last === undefined || !isIndex(last)) {
    return null
  }
  return { fieldPath: segments.slice(0, -1).join('.'), index: Number(last) }
}

/**
 * The DOM id Payload gives a blocks-field row in the Form Column
 * (`layout.2.columns.0.blocks`[1] → `layout-2-columns-0-blocks-row-1`).
 */
export function blockRowDomId({ fieldPath, index }: RowRef): string {
  return `${fieldPath.split('.').join('-')}-row-${index}`
}

/**
 * Maps a Form Column element id back to a Block's Path, given the Paths of the blocks fields in
 * the form. Returns null for ids that aren't blocks-field rows (array rows, other elements).
 */
export function blockPathFromRowDomId(
  id: string,
  blocksFieldPaths: Iterable<string>,
): null | string {
  const match = /^(.+)-row-(\d+)$/.exec(id)
  if (!match) {
    return null
  }
  const [, prefix, index] = match
  for (const fieldPath of blocksFieldPaths) {
    if (fieldPath.split('.').join('-') === prefix) {
      return `${fieldPath}.${index}`
    }
  }
  return null
}

/** Restructuring a Block in place: what the Selection toolbar offers. */
export type BlockOperation = 'delete' | 'duplicate' | 'move-down' | 'move-up'

export const BLOCK_OPERATIONS: readonly BlockOperation[] = [
  'move-up',
  'move-down',
  'duplicate',
  'delete',
]

/** Whether `op` can apply to row `index` of a field with `count` rows. */
export function canOperate(op: BlockOperation, index: number, count: number): boolean {
  if (index < 0 || index >= count) {
    return false
  }
  if (op === 'move-up') {
    return index > 0
  }
  if (op === 'move-down') {
    return index < count - 1
  }
  return true
}

/**
 * Where `path` points after `op` is applied to the Block at `blockPath`: Blocks after a deleted
 * one shift up, Blocks after a duplicate shift down, a moved Block swaps with its neighbour, and
 * everything nested inside them moves with them. Null if `path` was inside the deleted Block.
 *
 * `pathAfterOperation('layout.2.columns.0', 'move-up', 'layout.2')` → `layout.1.columns.0`
 */
export function pathAfterOperation(
  path: string,
  op: BlockOperation,
  blockPath: string,
): null | string {
  const row = blockRow(blockPath)
  if (!row || !path.startsWith(`${row.fieldPath}.`)) {
    return path
  }
  const [segment = '', ...rest] = path.slice(row.fieldPath.length + 1).split('.')
  if (!isIndex(segment)) {
    return path
  }
  const index = Number(segment)
  const moved = (to: number) => joinPath(row.fieldPath, to, ...rest)
  switch (op) {
    case 'delete':
      return index === row.index ? null : index > row.index ? moved(index - 1) : path
    case 'duplicate':
      return index > row.index ? moved(index + 1) : path
    case 'move-down':
      return index === row.index
        ? moved(index + 1)
        : index === row.index + 1
          ? moved(index - 1)
          : path
    case 'move-up':
      return index === row.index
        ? moved(index - 1)
        : index === row.index - 1
          ? moved(index + 1)
          : path
  }
}

/** The Block to select once `op` is done: the moved Block, the new copy, or none after a delete. */
export function selectionAfterOperation(op: BlockOperation, blockPath: string): null | string {
  const row = blockRow(blockPath)
  if (!row || op === 'delete') {
    return null
  }
  return op === 'duplicate'
    ? joinPath(row.fieldPath, row.index + 1)
    : pathAfterOperation(blockPath, op, blockPath)
}
