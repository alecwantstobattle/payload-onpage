// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { blocksOf, findDropZone } from '../markers'
import { PLACEHOLDER_TAG } from './placeholder'
import { createSelectionController, type SelectionController } from './selection'

// layout: [content, columns: [ [content], [] ], content]
const PAGE = `
  <div data-onpage-drop-zone="layout" data-onpage-allowed="content columns">
    <div data-onpage-block="layout.0" data-onpage-block-type="content"><p id="first">First</p></div>
    <div data-onpage-block="layout.1" data-onpage-block-type="columns">
      <div data-onpage-drop-zone="layout.1.columns.0.blocks" data-onpage-allowed="content">
        <div data-onpage-block="layout.1.columns.0.blocks.0" data-onpage-block-type="content">
          <p id="nested">Nested</p>
        </div>
      </div>
      <div data-onpage-drop-zone="layout.1.columns.1.blocks" data-onpage-allowed="content"></div>
    </div>
    <div data-onpage-block="layout.2" data-onpage-block-type="content"><p id="last">Last</p></div>
  </div>`

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 40))

let controller: null | SelectionController = null
function setup({ canInsert = true } = {}) {
  document.body.innerHTML = PAGE
  const onInsert = vi.fn()
  controller = createSelectionController({
    canInsert: () => canInsert,
    doc: document,
    onInsert,
    onSelect: vi.fn(),
  })
  const buttons = () =>
    [
      ...controller!.overlay.root.querySelectorAll<HTMLElement>(
        '[data-onpage-insert]:not([hidden])',
      ),
    ].map((b) => ({ el: b, index: b.dataset.index, kind: b.dataset.kind, zone: b.dataset.zone }))
  return { buttons, controller, onInsert }
}
const hover = (id: string) =>
  document.getElementById(id)!.dispatchEvent(new Event('pointerover', { bubbles: true }))

afterEach(() => {
  controller?.destroy()
  controller = null
})

describe('Drop Zone markers', () => {
  it('list a zone’s own Blocks, not those of zones nested inside them', () => {
    document.body.innerHTML = PAGE
    expect(blocksOf(findDropZone(document, 'layout')!).map((b) => b.dataset.onpageBlock)).toEqual([
      'layout.0',
      'layout.1',
      'layout.2',
    ])
    expect(blocksOf(findDropZone(document, 'layout.1.columns.1.blocks')!)).toHaveLength(0)
  })
})

describe('"+" buttons', () => {
  it('appear before and after the hovered Block, plus in every empty Drop Zone', async () => {
    const { buttons } = setup()
    hover('first')
    await nextFrame()
    expect(buttons().map(({ index, kind, zone }) => ({ index, kind, zone }))).toEqual([
      { index: '0', kind: 'edge', zone: 'layout' },
      { index: '1', kind: 'edge', zone: 'layout' },
      { index: '0', kind: 'empty', zone: 'layout.1.columns.1.blocks' },
    ])
  })

  it('insert at the end after the last Block, and into a nested zone around a nested Block', async () => {
    const { buttons } = setup()
    hover('last')
    await nextFrame()
    expect(buttons()[1]).toMatchObject({ index: '3', zone: 'layout' })
    hover('nested')
    await nextFrame()
    expect(
      buttons()
        .slice(0, 2)
        .map((b) => [b.zone, b.index]),
    ).toEqual([
      ['layout.1.columns.0.blocks', '0'],
      ['layout.1.columns.0.blocks', '1'],
    ])
  })

  it('report the Drop Zone and index when clicked', async () => {
    const { buttons, onInsert } = setup()
    hover('first')
    await nextFrame()
    buttons()[1]!.el.click()
    expect(onInsert).toHaveBeenCalledWith('layout', 1)
    buttons()[2]!.el.click()
    expect(onInsert).toHaveBeenLastCalledWith('layout.1.columns.1.blocks', 0)
  })

  it('follow the Selection when nothing is hovered', async () => {
    const { buttons, controller } = setup()
    controller.select('layout.2')
    await nextFrame()
    expect(
      buttons()
        .slice(0, 2)
        .map((b) => b.index),
    ).toEqual(['2', '3'])
  })

  it('stay on their Block while the pointer is on the Overlay', async () => {
    const { buttons, controller } = setup()
    hover('first')
    controller.overlay.host.dispatchEvent(new Event('pointerover', { bubbles: true }))
    await nextFrame()
    expect(buttons()[0]).toMatchObject({ index: '0', kind: 'edge' })
  })

  it('are hidden while the admin cannot insert', async () => {
    const { buttons } = setup({ canInsert: false })
    hover('first')
    await nextFrame()
    expect(buttons()).toHaveLength(0)
  })
})

describe('Placeholders', () => {
  const placeholders = () => [...document.querySelectorAll<HTMLElement>(PLACEHOLDER_TAG)]

  it.each([
    ['at the top', 'layout', 0, 'layout.0'],
    ['in the middle', 'layout', 2, 'layout.2'],
  ])('go %s, before the Block now at that index', (_, zone, index, before) => {
    const { controller } = setup()
    controller.placeholder(zone, index, 'Content')
    expect(placeholders()[0]!.nextElementSibling?.getAttribute('data-onpage-block')).toBe(before)
  })

  it('go after the last Block at the end, and inside an empty column', () => {
    const { controller } = setup()
    controller.placeholder('layout', 3, 'Content')
    expect(placeholders()[0]!.previousElementSibling?.getAttribute('data-onpage-block')).toBe(
      'layout.2',
    )
    controller.placeholder('layout.1.columns.1.blocks', 0, 'Content')
    const column = findDropZone(document, 'layout.1.columns.1.blocks')!
    expect(column.querySelector(PLACEHOLDER_TAG)).not.toBeNull()
    expect(placeholders()).toHaveLength(2)
  })

  it('show the block type’s label, isolated in a shadow root', () => {
    const { controller } = setup()
    controller.placeholder('layout', 1, 'Call to Action')
    expect(placeholders()[0]!.shadowRoot!.textContent).toContain('Adding Call to Action…')
  })

  it('carry the Selection until the real Block renders, then go away', async () => {
    const { buttons, controller } = setup()
    controller.placeholder('layout.1.columns.1.blocks', 0, 'Content')
    controller.select('layout.1.columns.1.blocks.0')
    await nextFrame()
    const outline = controller.overlay.root.querySelector<HTMLElement>(
      '[data-onpage-outline="selected"]',
    )!
    expect(outline.hidden).toBe(false)
    expect(outline.textContent).toBe('Content')
    // The empty zone's own "+" gives way to the Placeholder.
    expect(buttons().filter((b) => b.kind === 'empty')).toHaveLength(0)

    // The refresh renders the Block into the column.
    const block = document.createElement('div')
    block.dataset.onpageBlock = 'layout.1.columns.1.blocks.0'
    block.dataset.onpageBlockType = 'content'
    findDropZone(document, 'layout.1.columns.1.blocks')!.append(block)
    await nextFrame()
    expect(placeholders()).toHaveLength(0)
    expect(outline.textContent).toBe('content')
  })

  it('ignore unknown Drop Zones', () => {
    const { controller } = setup()
    controller.placeholder('missing', 0, 'Content')
    expect(placeholders()).toHaveLength(0)
  })

  it('are removed on destroy', () => {
    const { controller } = setup()
    controller.placeholder('layout', 0, 'Content')
    controller.destroy()
    expect(placeholders()).toHaveLength(0)
  })
})
