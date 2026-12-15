import { BLOCK_ATTR, BLOCK_TYPE_ATTR, closestBlock, findBlock } from '../markers'
import { isPath } from '../path'
import { createOverlay, type Overlay } from './overlay'

export type SelectionController = {
  destroy(): void
  /** Call around a Canvas refresh so the scroll position survives it. */
  beforeRefresh(): void
  readonly overlay: Overlay
  /** Shows the Selection (from the admin). `reveal` scrolls the Block into view. */
  select(path: null | string, reveal?: boolean): void
  readonly selectedPath: null | string
}

/** How long after a refresh the scroll position is held if the page jumps on its own. */
const SCROLL_HOLD_MS = 2000

/**
 * Tracks the Selection and hover inside the Canvas and draws them with the Overlay. Everything is
 * keyed by Path and re-resolved against the DOM on every frame that something changed, so it
 * survives refreshes, reorders and re-renders that replace the Block's element.
 */
export function createSelectionController({
  doc,
  onSelect,
}: {
  doc: Document
  /** The editor picked a Block on the Canvas (or cleared the Selection with Escape). */
  onSelect: (path: null | string) => void
}): SelectionController {
  const view = doc.defaultView
  const overlay = createOverlay(doc)
  let selectedPath: null | string = null
  let hoverPath: null | string = null
  let frame: null | number = null
  let heldScroll: { until: number; x: number; y: number } | null = null

  const target = (path: null | string) => {
    const element = path ? findBlock(doc, path) : null
    return element && path
      ? { element, label: element.getAttribute(BLOCK_TYPE_ATTR) ?? '', path }
      : null
  }

  const draw = () => {
    frame = null
    overlay.draw('selected', target(selectedPath))
    overlay.draw('hover', hoverPath === selectedPath ? null : target(hoverPath))
    if (heldScroll && view) {
      if (Date.now() > heldScroll.until) {
        heldScroll = null
      } else if (Math.abs(view.scrollY - heldScroll.y) > 1) {
        view.scrollTo(heldScroll.x, heldScroll.y)
      }
    }
  }
  const schedule = () => {
    if (frame === null) {
      frame = view ? view.requestAnimationFrame(draw) : (setTimeout(draw, 0) as unknown as number)
    }
  }

  const pathOf = (element: HTMLElement | null) => {
    const path = element?.getAttribute(BLOCK_ATTR)
    return isPath(path) ? path : null
  }

  const onClick = (event: MouseEvent) => {
    const path = pathOf(closestBlock(event.target))
    if (!path) {
      return
    }
    // Editing, not browsing: links and buttons inside Blocks don't fire.
    event.preventDefault()
    selectedPath = path
    schedule()
    onSelect(path)
  }
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Escape' && selectedPath) {
      selectedPath = null
      schedule()
      onSelect(null)
    }
  }
  const onPointerOver = (event: Event) => {
    const path = pathOf(closestBlock(event.target))
    if (path !== hoverPath) {
      hoverPath = path
      schedule()
    }
  }
  const onPointerLeave = () => {
    hoverPath = null
    schedule()
  }
  // The editor scrolling the Canvas themselves releases the held scroll position.
  const releaseScroll = () => {
    heldScroll = null
  }

  const mutations = view ? new view.MutationObserver(schedule) : null
  mutations?.observe(doc.body, {
    attributes: true,
    characterData: true,
    childList: true,
    subtree: true,
  })

  doc.addEventListener('click', onClick, true)
  doc.addEventListener('keydown', onKeyDown)
  doc.addEventListener('pointerover', onPointerOver)
  doc.documentElement.addEventListener('pointerleave', onPointerLeave)
  for (const type of ['wheel', 'touchstart', 'keydown'] as const) {
    doc.addEventListener(type, releaseScroll, { passive: true })
  }
  view?.addEventListener('scroll', schedule, { capture: true, passive: true })
  view?.addEventListener('resize', schedule)

  return {
    beforeRefresh: () => {
      if (view) {
        heldScroll = { until: Date.now() + SCROLL_HOLD_MS, x: view.scrollX, y: view.scrollY }
      }
    },
    destroy: () => {
      mutations?.disconnect()
      if (frame !== null) {
        view?.cancelAnimationFrame(frame)
      }
      doc.removeEventListener('click', onClick, true)
      doc.removeEventListener('keydown', onKeyDown)
      doc.removeEventListener('pointerover', onPointerOver)
      doc.documentElement.removeEventListener('pointerleave', onPointerLeave)
      for (const type of ['wheel', 'touchstart', 'keydown'] as const) {
        doc.removeEventListener(type, releaseScroll)
      }
      view?.removeEventListener('scroll', schedule, { capture: true })
      view?.removeEventListener('resize', schedule)
      overlay.destroy()
    },
    overlay,
    select: (path, reveal = false) => {
      selectedPath = path && isPath(path) ? path : null
      if (reveal && selectedPath) {
        const element = findBlock(doc, selectedPath)
        if (element && !isInView(element)) {
          element.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
      schedule()
    },
    get selectedPath() {
      return selectedPath
    },
  }
}

function isInView(element: Element) {
  const view = element.ownerDocument.defaultView
  if (!view) {
    return true
  }
  const rect = element.getBoundingClientRect()
  return rect.top >= 0 && rect.top < view.innerHeight
}
