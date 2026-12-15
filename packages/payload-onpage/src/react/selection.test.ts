// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { OVERLAY_TAG } from './overlay'
import { createSelectionController, type SelectionController } from './selection'

const PAGE = `
  <div data-onpage-drop-zone="layout" data-onpage-allowed="content columns">
    <div data-onpage-block="layout.0" data-onpage-block-type="content">
      <a href="/elsewhere" id="link">Read more</a>
    </div>
    <div data-onpage-block="layout.1" data-onpage-block-type="columns">
      <div data-onpage-drop-zone="layout.1.columns.0.blocks" data-onpage-allowed="content">
        <div data-onpage-block="layout.1.columns.0.blocks.0" data-onpage-block-type="content">
          <p id="nested">Nested</p>
        </div>
      </div>
    </div>
  </div>
  <footer id="outside">Footer</footer>`

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 40))

let controller: null | SelectionController = null
function setup(html = PAGE) {
  document.body.innerHTML = html
  const onSelect = vi.fn()
  controller = createSelectionController({ doc: document, onSelect })
  const outline = (kind: 'hover' | 'selected') =>
    controller!.overlay.root.querySelector<HTMLElement>(`[data-onpage-outline="${kind}"]`)!
  return { controller, onSelect, outline }
}

function click(id: string) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true })
  document.getElementById(id)!.dispatchEvent(event)
  return event
}

afterEach(() => {
  controller?.destroy()
  controller = null
})

describe('selecting on the Canvas', () => {
  it('selects the clicked Block, reports it and outlines it', async () => {
    const { onSelect, outline } = setup()
    click('link')
    expect(onSelect).toHaveBeenCalledWith('layout.0')
    await nextFrame()
    expect(outline('selected').hidden).toBe(false)
    expect(outline('selected').dataset.onpagePath).toBe('layout.0')
    expect(outline('selected').textContent).toBe('content')
  })

  it('selects the innermost Block for a click inside a nested one', () => {
    const { controller, onSelect } = setup()
    click('nested')
    expect(onSelect).toHaveBeenCalledWith('layout.1.columns.0.blocks.0')
    expect(controller.selectedPath).toBe('layout.1.columns.0.blocks.0')
  })

  it('keeps links inside Blocks from navigating, and leaves the rest of the page alone', () => {
    const { onSelect } = setup()
    expect(click('link').defaultPrevented).toBe(true)
    expect(click('outside').defaultPrevented).toBe(false)
    expect(onSelect).toHaveBeenCalledOnce()
  })

  it('clears the Selection on Escape', async () => {
    const { onSelect, outline } = setup()
    click('nested')
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(onSelect).toHaveBeenLastCalledWith(null)
    await nextFrame()
    expect(outline('selected').hidden).toBe(true)
  })
})

describe('selection from the admin', () => {
  it('outlines the Block without reporting back', async () => {
    const { controller, onSelect, outline } = setup()
    controller.select('layout.1')
    await nextFrame()
    expect(outline('selected').dataset.onpagePath).toBe('layout.1')
    expect(onSelect).not.toHaveBeenCalled()
  })

  it('ignores malformed Paths', () => {
    const { controller } = setup()
    controller.select('layout"] *')
    expect(controller.selectedPath).toBeNull()
  })
})

describe('surviving a refresh', () => {
  it('re-finds the selected Block by Path when the page re-renders', async () => {
    const { controller, outline } = setup()
    controller.select('layout.1.columns.0.blocks.0')
    await nextFrame()
    const before = outline('selected')

    // A refresh replaces the elements; the Path still resolves.
    document.body.innerHTML = PAGE.replace('Nested', 'Nested, edited')
    await nextFrame()
    expect(outline('selected')).toBe(before)
    expect(outline('selected').hidden).toBe(false)
    expect(outline('selected').dataset.onpagePath).toBe('layout.1.columns.0.blocks.0')
  })

  it('hides the outline while the Block is gone, and keeps the Selection', async () => {
    const { controller, outline } = setup()
    controller.select('layout.1')
    document.body.innerHTML = '<main>Nothing here</main>'
    await nextFrame()
    expect(outline('selected').hidden).toBe(true)
    expect(controller.selectedPath).toBe('layout.1')
  })

  it('restores the scroll position if the page jumps after a refresh', async () => {
    setup()
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 600 })
    controller!.beforeRefresh()
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 0 })
    document.body.innerHTML = PAGE
    await nextFrame()
    expect(scrollTo).toHaveBeenCalledWith(expect.any(Number), 600)
    scrollTo.mockRestore()
  })
})

describe('the Overlay', () => {
  it('lives in an open shadow root outside the page’s <body>, isolated from site styles', () => {
    setup()
    const host = document.querySelector(OVERLAY_TAG)!
    expect(host.parentElement).toBe(document.documentElement)
    expect(host.shadowRoot).toBe(controller!.overlay.root)
    expect(host.getAttribute('style')).toContain('all: initial')
    expect(host.getAttribute('style')).toContain('pointer-events: none')
    // The Overlay's styles are scoped to its shadow root, none in the page.
    expect(controller!.overlay.root.querySelector('style')).not.toBeNull()
    expect(document.head.querySelector('style')).toBeNull()
  })

  it('is removed on destroy', () => {
    setup()
    controller!.destroy()
    controller = null
    expect(document.querySelector(OVERLAY_TAG)).toBeNull()
  })
})
