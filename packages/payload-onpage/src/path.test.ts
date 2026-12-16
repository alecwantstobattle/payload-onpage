import { describe, expect, it } from 'vitest'

import {
  blockPathFromRowDomId,
  blockRow,
  blockRowDomId,
  canOperate,
  isPath,
  joinPath,
  pathAfterOperation,
  rowsAlongPath,
  selectionAfterOperation,
} from './path'

describe('isPath', () => {
  it.each(['layout', 'layout.0', 'layout.2.columns.0.blocks.1', 'hero.rich_text', 'a-b.0'])(
    'accepts %s',
    (path) => expect(isPath(path)).toBe(true),
  )

  it.each([
    ['empty', ''],
    ['an empty segment', 'layout..0'],
    ['a trailing dot', 'layout.'],
    ['a selector', 'layout"] *'],
    ['spaces', 'layout 0'],
    ['a non-string', 3],
    ['null', null],
    ['an absurd length', `a${'.b'.repeat(300)}`],
  ])('rejects %s', (_, value) => expect(isPath(value)).toBe(false))
})

describe('joinPath', () => {
  it('joins segments and row indexes', () => {
    expect(joinPath('layout', 2, 'columns', 0, 'blocks')).toBe('layout.2.columns.0.blocks')
  })

  it('skips empty segments, so a top-level field joins cleanly', () => {
    expect(joinPath('', 'layout', undefined, 0, null)).toBe('layout.0')
  })
})

describe('rowsAlongPath', () => {
  it('resolves a top-level Block to one row', () => {
    expect(rowsAlongPath('layout.3')).toEqual([{ fieldPath: 'layout', index: 3 }])
  })

  it('resolves a nested Block to every row on the way, outermost first', () => {
    expect(rowsAlongPath('layout.2.columns.0.blocks.1')).toEqual([
      { fieldPath: 'layout', index: 2 },
      { fieldPath: 'layout.2.columns', index: 0 },
      { fieldPath: 'layout.2.columns.0.blocks', index: 1 },
    ])
  })

  it('resolves a field inside a Block to the rows that contain it', () => {
    expect(rowsAlongPath('layout.2.columns.0.blocks.1.heading')).toEqual([
      { fieldPath: 'layout', index: 2 },
      { fieldPath: 'layout.2.columns', index: 0 },
      { fieldPath: 'layout.2.columns.0.blocks', index: 1 },
    ])
  })

  it('finds no rows in a plain field Path', () => {
    expect(rowsAlongPath('hero.richText')).toEqual([])
  })
})

describe('blockRow', () => {
  it('is the last row of a Block Path', () => {
    expect(blockRow('layout.2.columns.0.blocks.1')).toEqual({
      fieldPath: 'layout.2.columns.0.blocks',
      index: 1,
    })
  })

  it('is null for Paths that do not end in a row index', () => {
    expect(blockRow('layout')).toBeNull()
    expect(blockRow('layout.2.columns')).toBeNull()
    expect(blockRow('7')).toBeNull()
  })
})

describe('Form Column row ids', () => {
  const blocksFields = ['layout', 'layout.2.columns.0.blocks', 'layout.2.columns.1.blocks']

  it('match the ids Payload gives blocks-field rows', () => {
    expect(blockRowDomId({ fieldPath: 'layout', index: 0 })).toBe('layout-row-0')
    expect(blockRowDomId({ fieldPath: 'layout.2.columns.1.blocks', index: 3 })).toBe(
      'layout-2-columns-1-blocks-row-3',
    )
  })

  it('map back to the Block Path, top-level and nested', () => {
    expect(blockPathFromRowDomId('layout-row-4', blocksFields)).toBe('layout.4')
    expect(blockPathFromRowDomId('layout-2-columns-1-blocks-row-3', blocksFields)).toBe(
      'layout.2.columns.1.blocks.3',
    )
  })

  it('round-trip for every row of a nested Path', () => {
    const path = 'layout.2.columns.0.blocks.5'
    const row = blockRow(path)!
    expect(blockPathFromRowDomId(blockRowDomId(row), blocksFields)).toBe(path)
  })

  it('ignore ids that are not rows of a known blocks field', () => {
    expect(blockPathFromRowDomId('scroll-r1-row-0', blocksFields)).toBeNull()
    expect(blockPathFromRowDomId('layout-2-columns-row-0', blocksFields)).toBeNull()
    expect(blockPathFromRowDomId('field-title', blocksFields)).toBeNull()
  })
})

describe('block operations', () => {
  it('can move up except from the top, down except from the bottom, and always duplicate or delete', () => {
    expect(canOperate('move-up', 0, 3)).toBe(false)
    expect(canOperate('move-up', 2, 3)).toBe(true)
    expect(canOperate('move-down', 2, 3)).toBe(false)
    expect(canOperate('move-down', 0, 3)).toBe(true)
    expect(canOperate('duplicate', 0, 1)).toBe(true)
    expect(canOperate('delete', 0, 1)).toBe(true)
    expect(canOperate('delete', 3, 3)).toBe(false)
    expect(canOperate('move-down', 0, 1)).toBe(false)
  })

  it.each([
    // [path, op, on, after]
    ['layout.2', 'move-up', 'layout.2', 'layout.1'],
    ['layout.1', 'move-up', 'layout.2', 'layout.2'],
    ['layout.0', 'move-up', 'layout.2', 'layout.0'],
    ['layout.3', 'move-up', 'layout.2', 'layout.3'],
    ['layout.2', 'move-down', 'layout.2', 'layout.3'],
    ['layout.3', 'move-down', 'layout.2', 'layout.2'],
    ['layout.1', 'move-down', 'layout.2', 'layout.1'],
    ['layout.2', 'duplicate', 'layout.2', 'layout.2'],
    ['layout.3', 'duplicate', 'layout.2', 'layout.4'],
    ['layout.1', 'duplicate', 'layout.2', 'layout.1'],
    ['layout.2', 'delete', 'layout.2', null],
    ['layout.3', 'delete', 'layout.2', 'layout.2'],
    ['layout.1', 'delete', 'layout.2', 'layout.1'],
  ] as const)('%s after %s on %s → %s', (path, op, on, after) => {
    expect(pathAfterOperation(path, op, on)).toBe(after)
  })

  it('carries nested Paths along with the Block that contains them', () => {
    expect(pathAfterOperation('layout.2.columns.0.blocks.1', 'move-up', 'layout.2')).toBe(
      'layout.1.columns.0.blocks.1',
    )
    expect(pathAfterOperation('layout.3.columns.0.blocks.1', 'delete', 'layout.2')).toBe(
      'layout.2.columns.0.blocks.1',
    )
    expect(pathAfterOperation('layout.2.columns.0.blocks.1', 'delete', 'layout.2')).toBeNull()
    expect(pathAfterOperation('layout.4.columns.0', 'duplicate', 'layout.2')).toBe(
      'layout.5.columns.0',
    )
  })

  it('only touches the operated field, not other fields or deeper levels', () => {
    const nested = 'layout.1.columns.0.blocks.1'
    expect(pathAfterOperation('layout.2', 'delete', nested)).toBe('layout.2')
    expect(pathAfterOperation('layout.1.columns.1.blocks.2', 'delete', nested)).toBe(
      'layout.1.columns.1.blocks.2',
    )
    expect(pathAfterOperation('layout.1.columns.0.blocks.2', 'delete', nested)).toBe(
      'layout.1.columns.0.blocks.1',
    )
    expect(pathAfterOperation('layoutExtra.3', 'delete', 'layout.2')).toBe('layoutExtra.3')
  })

  it('selects the moved Block, the copy, or nothing after a delete', () => {
    expect(selectionAfterOperation('move-up', 'layout.1.columns.0.blocks.1')).toBe(
      'layout.1.columns.0.blocks.0',
    )
    expect(selectionAfterOperation('move-down', 'layout.0')).toBe('layout.1')
    expect(selectionAfterOperation('duplicate', 'layout.1.columns.0.blocks.1')).toBe(
      'layout.1.columns.0.blocks.2',
    )
    expect(selectionAfterOperation('delete', 'layout.0')).toBeNull()
  })
})
