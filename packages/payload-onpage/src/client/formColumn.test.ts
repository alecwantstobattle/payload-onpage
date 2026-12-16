// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import {
  blockPathAt,
  blocksFieldAt,
  blocksFieldPaths,
  type ConfigBlock,
  fieldAt,
  type ConfigField,
  type FormRows,
  labelText,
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

  it('writes the state of a just-added row, which has none and would fall back to initCollapsed', () => {
    const fields: FormRows = {
      layout: { rows: [block('a', true), { blockType: 'cta', id: 'new' }, block('c', true)] },
    }
    expect(planReveal('layout.1', fields)).toEqual([
      {
        collapsedIDs: ['a', 'c'],
        fieldPath: 'layout',
        rows: [
          block('a', true),
          { blockType: 'cta', collapsed: false, id: 'new' },
          block('c', true),
        ],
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

  it('switches to the tab holding a field outside any Block', () => {
    expect(tabsToReveal(pages, 'hero')).toEqual([{ path: '_index-1', tabIndex: 0 }])
  })
})

describe('blocksFieldAt', () => {
  const content: ConfigBlock = { fields: [{ name: 'richText', type: 'richText' }], slug: 'content' }
  const cta: ConfigBlock = { labels: { singular: 'Call to Action' }, slug: 'cta' }
  const media: ConfigBlock = { slug: 'mediaBlock' }
  const columns: ConfigBlock = {
    fields: [
      {
        name: 'columns',
        type: 'array',
        fields: [{ name: 'blocks', type: 'blocks', blocks: [content, cta] }],
      },
    ],
    slug: 'columns',
  }
  // The demo's shape: layout in an unnamed tab, Columns nesting a blocks field per column.
  const pages: ConfigField[] = [
    { name: 'title', type: 'text' },
    {
      type: 'tabs',
      tabs: [
        { fields: [{ name: 'hero', type: 'group', fields: [{ name: 'type', type: 'select' }] }] },
        {
          fields: [
            {
              name: 'layout',
              type: 'blocks',
              blocks: [content, cta, columns],
              labels: { singular: 'Section' },
            },
          ],
        },
      ],
    },
    {
      name: 'meta',
      type: 'group',
      fields: [{ name: 'extras', type: 'blocks', blockReferences: ['mediaBlock', cta] }],
    },
  ]
  const rows: FormRows = {
    layout: { rows: [block('a'), { blockType: 'columns', id: 'b' }, block('c')] },
    'layout.1.columns': { rows: [{ id: 'col0' }, { id: 'col1' }] },
  }

  it('finds a top-level blocks field inside a tab, with its allowed blocks', () => {
    const info = blocksFieldAt(pages, 'layout', rows)!
    expect(info.blocks.map((b) => b.slug)).toEqual(['content', 'cta', 'columns'])
    expect(info.field.labels?.singular).toBe('Section')
    expect(info.schemaPath).toBe('_index-1-1.layout')
  })

  it('finds a blocks field nested in a Block’s array row, offering only its own blocks', () => {
    const info = blocksFieldAt(pages, 'layout.1.columns.0.blocks', rows)!
    expect(info.blocks.map((b) => b.slug)).toEqual(['content', 'cta'])
    expect(info.schemaPath).toBe('_index-1-1.layout.columns.columns.blocks')
  })

  it('resolves block references through the blocks map', () => {
    const info = blocksFieldAt(pages, 'meta.extras', rows, { mediaBlock: media })!
    expect(info.blocks.map((b) => b.slug)).toEqual(['mediaBlock', 'cta'])
  })

  it('is null for fields that are not blocks fields, and for unknown Paths', () => {
    expect(blocksFieldAt(pages, 'title', rows)).toBeNull()
    expect(blocksFieldAt(pages, 'layout.1.columns', rows)).toBeNull()
    expect(blocksFieldAt(pages, 'layout.0.columns.0.blocks', rows)).toBeNull()
    expect(blocksFieldAt(pages, 'nope', rows)).toBeNull()
  })
})

describe('fieldAt', () => {
  const content: ConfigBlock = {
    fields: [
      {
        name: 'columns',
        type: 'array',
        fields: [
          { name: 'heading', type: 'text' },
          { name: 'body', type: 'textarea' },
        ],
      },
    ],
    slug: 'content',
  }
  const cta: ConfigBlock = { fields: [{ name: 'heading', type: 'text' }], slug: 'cta' }
  const columns: ConfigBlock = {
    fields: [
      {
        name: 'columns',
        type: 'array',
        fields: [{ name: 'blocks', type: 'blocks', blocks: [content, cta] }],
      },
    ],
    slug: 'columns',
  }
  const pages: ConfigField[] = [
    { name: 'title', type: 'text' },
    {
      type: 'tabs',
      tabs: [
        { fields: [{ name: 'hero', type: 'group', fields: [{ name: 'type', type: 'select' }] }] },
        { fields: [{ name: 'layout', type: 'blocks', blocks: [content, cta, columns] }] },
      ],
    },
  ]
  const rows: FormRows = {
    layout: {
      rows: [
        { blockType: 'cta', id: 'a' },
        { blockType: 'columns', id: 'b' },
      ],
    },
    'layout.1.columns.0.blocks': { rows: [{ blockType: 'content', id: 'c' }] },
  }

  it('finds fields at the top level, in groups and in Blocks', () => {
    expect(fieldAt(pages, 'title', rows)?.type).toBe('text')
    expect(fieldAt(pages, 'hero.type', rows)?.type).toBe('select')
    expect(fieldAt(pages, 'layout.0.heading', rows)?.type).toBe('text')
  })

  it('finds fields in a nested Block’s array rows', () => {
    const field = fieldAt(pages, 'layout.1.columns.0.blocks.0.columns.2.body', rows)
    expect(field).toMatchObject({ name: 'body', type: 'textarea' })
  })

  it('is null for unknown Paths and fields of another block type', () => {
    expect(fieldAt(pages, 'layout.0.body', rows)).toBeNull()
    expect(fieldAt(pages, 'layout.5.heading', rows)).toBeNull()
    expect(fieldAt(pages, 'nope', rows)).toBeNull()
  })
})

describe('labelText', () => {
  it('uses plain labels, the admin language, then any language, then the fallback', () => {
    expect(labelText('Content', 'es', 'content')).toBe('Content')
    expect(labelText({ en: 'Content', es: 'Contenido' }, 'es', 'content')).toBe('Contenido')
    expect(labelText({ en: 'Content' }, 'fr', 'content')).toBe('Content')
    expect(labelText(undefined, 'en', 'content')).toBe('content')
  })
})
