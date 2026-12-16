import {
  BLOCK_ATTR,
  BLOCK_TYPE_ATTR,
  blocksOf,
  closestBlock,
  DROP_ZONE_ATTR,
  dropZones,
  findBlock,
  findDropZone,
} from '../markers'
import { blockRow, isPath, joinPath } from '../path'
import { createOverlay, type InsertButton, type Overlay } from './overlay'
import { insertPlaceholder } from './placeholder'

export type SelectionController = {
  destroy(): void
  /** Call around a Canvas refresh so the scroll position survives it. */
  beforeRefresh(): void
  readonly overlay: Overlay
  /**
   * Shows a Placeholder where a Block was just added (at `index` of the Drop Zone at `zonePath`)
   * until the page renders the real one.
   */
  placeholder(zonePath: string, index: number, label: string): void
  /** Redraws the Overlay, e.g. after the admin connects and "+" buttons become available. */
  redraw(): void
  /** Shows the Selection (from the admin). `reveal` scrolls the Block into view. */
  select(path: null | string, reveal?: boolean): void
  readonly selectedPath: null | string
}

/** How long after a refresh the scroll position is held if the page jumps on its own. */
const SCROLL_HOLD_MS = 2000
/** How long a Placeholder waits for its Block before giving up (e.g. the autosave failed). */
const PLACEHOLDER_TIMEOUT_MS = 15_000

type PendingInsert = { blocksBefore: number; element: HTMLElement; until: number; zone: Element }

/**
 * Tracks the Selection and hover inside the Canvas and draws them with the Overlay. Everything is
 * keyed by Path and re-resolved against the DOM on every frame that something changed, so it
 * survives refreshes, reorders and re-renders that replace the Block's element.
 */
export function createSelectionController({
  canInsert = () => true,
  doc,
  onInsert,
  onSelect,
}: {
  /** Whether "+" buttons can be used right now (the admin supports inserting). */
  canInsert?: () => boolean
  doc: Document
  /** The editor clicked a "+" button. Without this, no "+" buttons are shown. */
  onInsert?: (zonePath: string, index: number) => void
  /** The editor picked a Block on the Canvas (or cleared the Selection with Escape). */
  onSelect: (path: null | string) => void
}): SelectionController {
  const view = doc.defaultView
  const overlay = createOverlay(doc, { onInsert })
  /** Placeholders by the Path the new Block will have. */
  const pending = new Map<string, PendingInsert>()
  let selectedPath: null | string = null
  let hoverPath: null | string = null
  let frame: null | number = null
  let heldScroll: { until: number; x: number; y: number } | null = null

  const target = (path: null | string) => {
    if (!path) {
      return null
    }
    // A Block that was just added is shown by its Placeholder until it renders.
    const placeholder = pending.get(path)?.element
    if (placeholder) {
      return { element: placeholder, label: placeholder.dataset.onpageLabel ?? '', path }
    }
    const element = findBlock(doc, path)
    return element ? { element, label: element.getAttribute(BLOCK_TYPE_ATTR) ?? '', path } : null
  }

  /** Removes Placeholders whose Block has rendered (or that waited too long). */
  const settlePlaceholders = () => {
    for (const [path, insert] of pending) {
      const rendered = insert.zone.isConnected && blocksOf(insert.zone).length > insert.blocksBefore
      if (rendered || !insert.zone.isConnected || Date.now() > insert.until) {
        insert.element.remove()
        pending.delete(path)
      }
    }
  }

  const insertButtons = (): InsertButton[] => {
    if (!onInsert || !canInsert()) {
      return []
    }
    const buttons: InsertButton[] = []
    // Before and after the hovered Block, or the selected one when nothing is hovered.
    const anchorPath = hoverPath ?? selectedPath
    const anchor = anchorPath && !pending.has(anchorPath) ? findBlock(doc, anchorPath) : null
    const row = anchorPath ? blockRow(anchorPath) : null
    if (anchor && row) {
      const rect = anchor.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      buttons.push(
        { index: row.index, kind: 'edge', x, y: rect.top, zonePath: row.fieldPath },
        { index: row.index + 1, kind: 'edge', x, y: rect.bottom, zonePath: row.fieldPath },
      )
    }
    // Every empty Drop Zone, at any depth.
    for (const zone of dropZones(doc)) {
      const zonePath = zone.getAttribute(DROP_ZONE_ATTR)
      if (!isPath(zonePath) || blocksOf(zone).length > 0 || pending.has(joinPath(zonePath, 0))) {
        continue
      }
      const rect = zone.getBoundingClientRect()
      buttons.push({
        index: 0,
        kind: 'empty',
        x: rect.left + rect.width / 2,
        y: rect.top,
        zonePath,
      })
    }
    return buttons
  }

  const draw = () => {
    frame = null
    settlePlaceholders()
    overlay.draw('selected', target(selectedPath))
    overlay.draw('hover', hoverPath === selectedPath ? null : target(hoverPath))
    overlay.drawInserts(insertButtons())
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
    // Moving onto the Overlay's own buttons keeps the Block they belong to hovered.
    if (event.target === overlay.host) {
      return
    }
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
      for (const insert of pending.values()) {
        insert.element.remove()
      }
      pending.clear()
      overlay.destroy()
    },
    overlay,
    placeholder: (zonePath, index, label) => {
      const zone = isPath(zonePath) ? findDropZone(doc, zonePath) : null
      if (!zone) {
        return
      }
      const path = joinPath(zonePath, index)
      pending.get(path)?.element.remove()
      pending.set(path, {
        blocksBefore: blocksOf(zone).length,
        element: insertPlaceholder(doc, zone, index, label),
        until: Date.now() + PLACEHOLDER_TIMEOUT_MS,
        zone,
      })
      setTimeout(schedule, PLACEHOLDER_TIMEOUT_MS + 50)
      schedule()
    },
    redraw: schedule,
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
