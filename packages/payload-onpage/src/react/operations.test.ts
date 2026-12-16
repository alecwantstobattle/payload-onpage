// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { BlockOperation } from '../path'

import { findBlock, findDropZone } from '../markers'
import { createSelectionController, type SelectionController } from './selection'

// layout: [content A, columns: [ [content X, content Y] ], content C]
const PAGE = `
  <div data-onpage-drop-zone="layout" data-onpage-allowed="content columns">
    <div data-onpage-block="layout.0" data-onpage-block-type="content"><p id="a">A</p></div>
    <div data-onpage-block="layout.1" data-onpage-block-type="columns">
      <div data-onpage-drop-zone="layout.1.columns.0.blocks" data-onpage-allowed="content">
        <div data-onpage-block="layout.1.columns.0.blocks.0" data-onpage-block-type="content"><p id="x">X</p></div>
        <div data-onpage-block="layout.1.columns.0.blocks.1" data-onpage-block-type="content"><p id="y">Y</p></div>
      </div>
    </div>
    <div data-onpage-block="layout.2" data-onpage-block-type="content"><p id="c">C</p></div>
  </div>`

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 40))

let controller: null | SelectionController = null
function setup({ canOperate = true, sent = true } = {}) {
  document.body.innerHTML = PAGE
  const onOperate = vi.fn((_op: BlockOperation, _path: string) => sent)
  const onSelect = vi.fn()
  const onInsert = vi.fn()
  controller = createSelectionController({
    canOperate: () => canOperate,
    doc: document,
    onInsert,
    onOperate,
    onSelect,
  })
  const root = controller.overlay.root
  const toolbar = () => root.querySelector<HTMLElement>('[data-onpage-toolbar]')!
  const button = (op: BlockOperation) =>
    root.querySelector<HTMLButtonElement>(`[data-onpage-operation="${op}"]`)!
  const disabled = () =>
    [...root.querySelectorAll<HTMLButtonElement>('[data-onpage-operation]')]
      .filter((b) => b.disabled)
      .map((b) => b.dataset.onpageOperation)
  const selected = () => root.querySelector<HTMLElement>('[data-onpage-outline="selected"]')!
  const removals = () =>
    [...root.querySelectorAll<HTMLElement>('[data-onpage-removal]')].filter((b) => !b.hidden)
  const inserts = () => root.querySelectorAll('[data-onpage-insert]:not([hidden])')
  return {
    button,
    controller,
    disabled,
    inserts,
    onOperate,
    onSelect,
    removals,
    selected,
    toolbar,
  }
}
const click = (id: string) => document.getElementById(id)!.click()
const hover = (id: string) =>
  document.getElementById(id)!.dispatchEvent(new Event('pointerover', { bubbles: true }))

/** What the refresh does to a keyed list: React moves the same elements and updates their Paths. */
function renderMove(from: string, to: string) {
  const moving = findBlock(document, from)!
  const other = findBlock(document, to)!
  const zone = moving.parentElement!
  if (moving.compareDocumentPosition(other) & Node.DOCUMENT_POSITION_FOLLOWING) {
    zone.insertBefore(other, moving)
  } else {
    zone.insertBefore(moving, other)
  }
  moving.setAttribute('data-onpage-block', to)
  other.setAttribute('data-onpage-block', from)
}

afterEach(() => {
  controller?.destroy()
  controller = null
})

describe('the toolbar', () => {
  it('appears on the selected Block, labelled for screen readers', async () => {
    const { button, controller, toolbar } = setup()
    expect(toolbar().hidden).toBe(true)
    controller.select('layout.2')
    await nextFrame()
    expect(toolbar().hidden).toBe(false)
    expect(toolbar().getAttribute('role')).toBe('toolbar')
    expect(toolbar().dataset.onpagePath).toBe('layout.2')
    expect(button('duplicate').getAttribute('aria-label')).toBe('Duplicate')
  })

  it.each([
    ['the first Block', 'layout.0', ['move-up']],
    ['a middle Block', 'layout.1', []],
    ['the last Block', 'layout.2', ['move-down']],
    ['the first nested Block', 'layout.1.columns.0.blocks.0', ['move-up']],
    ['the last nested Block', 'layout.1.columns.0.blocks.1', ['move-down']],
  ])('disables moves past the edges of the Drop Zone for %s', async (_, path, expected) => {
    const { controller, disabled } = setup()
    controller.select(path)
    await nextFrame()
    expect(disabled()).toEqual(expected)
  })

  it('disables both moves for an only child', async () => {
    const { controller, disabled } = setup()
    findBlock(document, 'layout.1.columns.0.blocks.1')!.remove()
    controller.select('layout.1.columns.0.blocks.0')
    await nextFrame()
    expect(disabled()).toEqual(['move-up', 'move-down'])
  })

  it('asks the admin to run the operation on the selected Block', async () => {
    const { button, controller, onOperate } = setup()
    controller.select('layout.1.columns.0.blocks.1')
    await nextFrame()
    button('duplicate').click()
    expect(onOperate).toHaveBeenCalledWith('duplicate', 'layout.1.columns.0.blocks.1')
  })

  it('ignores disabled buttons', async () => {
    const { button, controller, onOperate } = setup()
    controller.select('layout.0')
    await nextFrame()
    button('move-up').click()
    expect(onOperate).not.toHaveBeenCalled()
  })

  it('is hidden while the admin cannot run operations', async () => {
    const { controller, toolbar } = setup({ canOperate: false })
    controller.select('layout.0')
    await nextFrame()
    expect(toolbar().hidden).toBe(true)
  })
})

describe('until the refresh lands', () => {
  it('a moved Block keeps its outline, under its new Path, until it renders there', async () => {
    const { button, controller, selected, toolbar } = setup()
    controller.select('layout.0')
    await nextFrame()
    button('move-down').click()
    await nextFrame()
    expect(controller.selectedPath).toBe('layout.1')
    // Still drawn around A (now at its old position), not around the Columns block at layout.1.
    expect(selected().dataset.onpagePath).toBe('layout.1')
    expect(selected().textContent).toBe('content')
    expect(toolbar().hidden).toBe(true)

    renderMove('layout.0', 'layout.1')
    await nextFrame()
    expect(findBlock(document, 'layout.1')!.textContent).toBe('A')
    expect(toolbar().hidden).toBe(false)
    expect(toolbar().dataset.onpagePath).toBe('layout.1')
  })

  it('a busy Drop Zone ignores clicks, hover and "+" — its Paths are stale', async () => {
    const { button, controller, inserts, onSelect } = setup()
    controller.select('layout.1.columns.0.blocks.0')
    await nextFrame()
    button('move-down').click()
    click('x')
    hover('x')
    await nextFrame()
    expect(onSelect).not.toHaveBeenCalled()
    expect(inserts()).toHaveLength(0)
    // Other Drop Zones are unaffected.
    click('c')
    expect(onSelect).toHaveBeenCalledWith('layout.2')
  })

  it('a deleted Block is dimmed and unselected until it is gone', async () => {
    const { button, controller, removals, selected } = setup()
    controller.select('layout.2')
    await nextFrame()
    button('delete').click()
    await nextFrame()
    expect(controller.selectedPath).toBeNull()
    expect(selected().hidden).toBe(true)
    expect(removals()).toHaveLength(1)

    findBlock(document, 'layout.2')!.remove()
    await nextFrame()
    expect(removals()).toHaveLength(0)
  })

  it('a duplicate shows the admin’s Placeholder after the original, then the copy', async () => {
    const { button, controller, toolbar } = setup()
    controller.select('layout.0')
    await nextFrame()
    button('duplicate').click()
    // The admin answers with a Placeholder and the new Selection.
    controller.placeholder('layout', 1, 'Content')
    controller.select('layout.1')
    await nextFrame()
    const placeholder = document.querySelector('onpage-placeholder')!
    expect(placeholder.previousElementSibling?.getAttribute('data-onpage-block')).toBe('layout.0')
    expect(toolbar().hidden).toBe(true)

    const copy = document.createElement('div')
    copy.dataset.onpageBlock = 'layout.1'
    copy.dataset.onpageBlockType = 'content'
    placeholder.after(copy)
    await nextFrame()
    expect(document.querySelector('onpage-placeholder')).toBeNull()
    expect(toolbar().hidden).toBe(false)
  })

  it('nothing changes if the request could not be sent', async () => {
    const { button, controller, removals } = setup({ sent: false })
    controller.select('layout.2')
    await nextFrame()
    button('delete').click()
    await nextFrame()
    expect(controller.selectedPath).toBe('layout.2')
    expect(removals()).toHaveLength(0)
  })

  it('gives up waiting after the timeout, so a failed save does not lock the zone', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      const { button, controller, onSelect } = setup()
      controller.select('layout.0')
      await nextFrame()
      button('move-down').click()
      vi.setSystemTime(Date.now() + 16_000)
      controller.redraw()
      await nextFrame()
      click('c')
      expect(onSelect).toHaveBeenCalledWith('layout.2')
    } finally {
      vi.useRealTimers()
    }
  })

  it('pending changes are cleaned up on destroy', async () => {
    const { button, controller } = setup()
    controller.select('layout.0')
    await nextFrame()
    button('duplicate').click()
    controller.placeholder('layout', 1, 'Content')
    controller.destroy()
    expect(document.querySelector('onpage-placeholder')).toBeNull()
    expect(findDropZone(document, 'layout')).not.toBeNull()
  })
})
