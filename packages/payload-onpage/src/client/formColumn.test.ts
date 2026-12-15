// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import {
  blockPathAt,
  blocksFieldPaths,
  type ConfigField,
  type FormRows,
  planReveal,
  tabsToReveal,
} from './formColumn'

const block = (id: string, collapsed = false) => ({ blockType: 'content', collapsed, id })

function form(): FormRows {
  return {
    layout: { rows: [block('a', true), block('b'), block('c', true)] },
    'layout.1.columns': {
      rows: [
        { collapsed: true, id: 'col0' },
        { collapsed: true, id: 'col1' },
      ],
    },
    'layout.1.columns.0.blocks': { rows: [block('x'), block('y')] },
    'layout.1.columns.1.blocks': { rows: [block('p'), block('q', true), block('r')] },
    title: {},
  }
}

describe('planReveal', () => {
  it('expands a top-level Block and collapses its siblings', () => {
    expect(planReveal('layout.0', form())).toEqual([
      {
        collapsedIDs: ['b', 'c'],
        fieldPath: 'layout',
        rows: [block('a'), block('b', true), block('c', true)],
      },
    ])
  })

  it('expands every row on the way to a nested Block, leaving their siblings alone', () => {
    const updates = planReveal('layout.1.columns.1.blocks.1', form())
    expect(updates.map((u) => u.fieldPath)).toEqual([
      // layout.1 is already expanded, so `layout` needs no update.
      'layout.1.columns',
      'layout.1.columns.1.blocks',
    ])
    expect(updates[0]!.rows).toEqual([
      { collapsed: true, id: 'col0' },
      { collapsed: false, id: 'col1' },
    ])
    expect(updates[1]).toEqual({
      collapsedIDs: ['p', 'r'],
      fieldPath: 'layout.1.columns.1.blocks',
      rows: [block('p', true), block('q'), block('r', true)],
    })
  })

  it('changes nothing when the Block is already revealed', () => {
    const fields = form()
    fields.layout = { rows: [block('a', true), block('b'), block('c', true)] }
    expect(planReveal('layout.1', fields)).toEqual([])
  })

  it('skips rows that are not in the form state', () => {
    expect(planReveal('layout.9', form())).toEqual([])
    expect(planReveal('other.0.blocks.0', form())).toEqual([])
  })
})

describe('blocksFieldPaths', () => {
  it('lists blocks fields, not array fields or plain fields', () => {
    expect(blocksFieldPaths(form())).toEqual([
      'layout',
      'layout.1.columns.0.blocks',
      'layout.1.columns.1.blocks',
    ])
  })
})

describe('blockPathAt', () => {
  function formColumn() {
    document.body.innerHTML = `
      <div id="layout-row-1">
        <button id="toggle">Columns</button>
        <div id="scroll-r7-row-1">
          <div id="layout-1-columns-1-blocks-row-2"><input id="heading" /></div>
        </div>
      </div>
      <div id="field-title"><input id="title" /></div>`
    return (id: string) => document.getElementById(id)
  }

  it('resolves an element in a top-level Block’s row', () => {
    const el = formColumn()
    expect(blockPathAt(el('toggle'), form())).toBe('layout.1')
  })

  it('resolves to the innermost Block for an element in a nested row', () => {
    const el = formColumn()
    expect(blockPathAt(el('heading'), form())).toBe('layout.1.columns.1.blocks.2')
  })

  it('is null outside blocks-field rows', () => {
    const el = formColumn()
    expect(blockPathAt(el('title'), form())).toBeNull()
    expect(blockPathAt(null, form())).toBeNull()
  })
})

describe('tabsToReveal', () => {
  // Shaped like the website template's Pages collection: layout sits in an unnamed tab.
  const pages: ConfigField[] = [
    { name: 'title', type: 'text' },
    {
      type: 'tabs',
      tabs: [
        { fields: [{ name: 'hero', type: 'group', fields: [] }] },
        { fields: [{ name: 'layout', type: 'blocks' }] },
        { name: 'meta', fields: [{ name: 'sections', type: 'blocks' }] },
      ],
    },
    { name: 'publishedAt', type: 'date' },
  ]

  it('switches to the unnamed tab holding a top-level blocks field', () => {
    expect(tabsToReveal(pages, 'layout.3')).toEqual([{ path: '_index-1', tabIndex: 1 }])
  })

  it('uses the outermost blocks field for nested Blocks', () => {
    expect(tabsToReveal(pages, 'layout.1.columns.0.blocks.2')).toEqual([
      { path: '_index-1', tabIndex: 1 },
    ])
  })

  it('finds blocks fields inside named tabs', () => {
    expect(tabsToReveal(pages, 'meta.sections.0')).toEqual([{ path: '_index-1', tabIndex: 2 }])
  })

  it('follows tabs nested in rows and other tabs', () => {
    const fields: ConfigField[] = [
      {
        type: 'row',
        fields: [
          {
            type: 'tabs',
            tabs: [
              { fields: [] },
              {
                fields: [
                  {
                    type: 'tabs',
                    tabs: [{ fields: [] }, { fields: [{ name: 'body', type: 'blocks' }] }],
                  },
                ],
              },
            ],
          },
        ],
      },
    ]
    expect(tabsToReveal(fields, 'body.0')).toEqual([
      { path: '_index-0-0', tabIndex: 1 },
      { path: '_index-0-0-1-0', tabIndex: 1 },
    ])
  })

  it('needs no switch for a blocks field outside tabs, and nothing for unknown fields', () => {
    expect(tabsToReveal([{ name: 'layout', type: 'blocks' }], 'layout.0')).toEqual([])
    expect(tabsToReveal(pages, 'missing.0')).toEqual([])
    expect(tabsToReveal(pages, 'title')).toEqual([])
  })
})
