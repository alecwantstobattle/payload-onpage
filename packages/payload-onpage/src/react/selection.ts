import { errorsByBlock } from '../errors'
import {
  BLOCK_ATTR,
  BLOCK_TYPE_ATTR,
  blocksOf,
  closestBlock,
  closestField,
  DROP_ZONE_ATTR,
  FIELD_ATTR,
  dropZones,
  findBlock,
  findDropZone,
} from '../markers'
import {
  BLOCK_OPERATIONS,
  type BlockOperation,
  blockRow,
  canOperate as canApply,
  isPath,
  joinPath,
  selectionAfterOperation,
} from '../path'
import { createOverlay, type InsertButton, type Overlay, type Toolbar } from './overlay'
import { insertPlaceholder } from './placeholder'

export type SelectionController = {
  destroy(): void
  /** Call around a Canvas refresh so the scroll position survives it. */
  beforeRefresh(): void
  /**
   * Shows these fields' validation errors (from the admin): each errored Block outlined with a
   * count, each errored Field Marker highlighted. Replaces the errors shown before.
   */
  errors(paths: readonly string[]): void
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
/** How long a pending change waits for the refresh before giving up (e.g. the autosave failed). */
const PENDING_TIMEOUT_MS = 15_000

/**
 * A change the admin made to a Drop Zone that the Canvas hasn't rendered yet. Until it settles,
 * the zone is busy: its Blocks' Paths are stale, so they can't be picked, hovered or operated on.
 */
type PendingChange = {
  /** Removes anything the change added to the page. */
  cleanup?: () => void
  /** Shown for `path` until the refresh: a Placeholder, or a moved Block at its old position. */
  element?: HTMLElement
  label?: string
  path?: string
  /** A deleted Block, dimmed until the refresh takes it away. */
  removing?: HTMLElement
  settled: () => boolean
  until: number
  zonePath: string
}

/**
 * Tracks the Selection and hover inside the Canvas and draws them with the Overlay. Everything is
 * keyed by Path and re-resolved against the DOM on every frame that something changed, so it
 * survives refreshes, reorders and re-renders that replace the Block's element.
 */
export function createSelectionController({
  canInsert = () => true,
  canOperate = () => true,
  doc,
  editingField = () => null,
  onFieldClick,
  onInsert,
  onOperate,
  onSelect,
}: {
  /** Whether "+" buttons can be used right now (the admin supports inserting). */
  canInsert?: () => boolean
  /** Whether the toolbar can be used right now (the admin supports operations). */
  canOperate?: () => boolean
  doc: Document
  /** The Inline Field being typed into, outlined while it is. */
  editingField?: () => HTMLElement | null
  /** The editor clicked a Field Marker (after its Block, if any, was selected). */
  onFieldClick?: (element: HTMLElement, point: { x: number; y: number }) => void
  /** The editor clicked a "+" button. Without this, no "+" buttons are shown. */
  onInsert?: (zonePath: string, index: number) => void
  /**
   * The editor clicked a toolbar button. Without this, no toolbar is shown. Return false if the
   * request couldn't be sent.
   */
  onOperate?: (op: BlockOperation, path: string) => boolean | void
  /** The editor picked a Block on the Canvas (or cleared the Selection with Escape). */
  onSelect: (path: null | string) => void
}): SelectionController {
  const view = doc.defaultView
  const overlay = createOverlay(doc, { onInsert, onOperate: (op, path) => operate(op, path) })
  const changes: PendingChange[] = []
  let selectedPath: null | string = null
  let hoverPath: null | string = null
  let hoverField: HTMLElement | null = null
  let errorPaths: readonly string[] = []
  let frame: null | number = null
  let heldScroll: { until: number; x: number; y: number } | null = null

  /** Whether `path` is (or is inside) a Drop Zone with a change the Canvas hasn't rendered yet. */
  const isBusy = (path: null | string) =>
    Boolean(path) && changes.some((c) => path === c.zonePath || path!.startsWith(`${c.zonePath}.`))

  const target = (path: null | string) => {
    if (!path) {
      return null
    }
    // A Block that was just added or moved is shown where it is now, until the refresh.
    const change = changes.find((c) => c.path === path && c.element)
    if (change?.element) {
      const label = change.label ?? change.element.getAttribute(BLOCK_TYPE_ATTR) ?? ''
      return { element: change.element, label, path }
    }
    const element = findBlock(doc, path)
    return element ? { element, label: element.getAttribute(BLOCK_TYPE_ATTR) ?? '', path } : null
  }

  const track = (change: PendingChange) => {
    changes.push(change)
    setTimeout(schedule, PENDING_TIMEOUT_MS + 50)
    schedule()
  }

  /** Drops changes the page has rendered (or that waited too long). */
  const settle = () => {
    for (const change of [...changes]) {
      if (change.settled() || Date.now() > change.until) {
        change.cleanup?.()
        changes.splice(changes.indexOf(change), 1)
      }
    }
  }

  /** The Block at `path` with its Drop Zone and position, if it's on the page and not busy. */
  const locate = (path: null | string) => {
    const row = path ? blockRow(path) : null
    const element = path && row && !isBusy(path) ? findBlock(doc, path) : null
    const zone = row && element ? findDropZone(doc, row.fieldPath) : null
    return row && element && zone
      ? { count: blocksOf(zone).length, element, index: row.index, path: path!, row, zone }
      : null
  }

  const operate = (op: BlockOperation, path: string) => {
    const block = locate(path)
    if (!block || !canApply(op, block.index, block.count) || onOperate?.(op, path) === false) {
      return
    }
    const { element, row, zone } = block
    if (op === 'move-up' || op === 'move-down') {
      // The Block keeps its element (Blocks are keyed by id), which gets its new Path on refresh.
      const newPath = selectionAfterOperation(op, path)!
      selectedPath = newPath
      track({
        element,
        path: newPath,
        settled: () => !element.isConnected || element.getAttribute(BLOCK_ATTR) === newPath,
        until: Date.now() + PENDING_TIMEOUT_MS,
        zonePath: row.fieldPath,
      })
    } else if (op === 'delete') {
      const blocksBefore = block.count
      selectedPath = null
      hoverPath = null
      track({
        removing: element,
        settled: () =>
          !element.isConnected || !zone.isConnected || blocksOf(zone).length < blocksBefore,
        until: Date.now() + PENDING_TIMEOUT_MS,
        zonePath: row.fieldPath,
      })
    }
    // A duplicate's Placeholder and Selection come from the admin, which knows the label.
  }

  const toolbar = (): null | Toolbar => {
    if (!onOperate || !canOperate()) {
      return null
    }
    const block = locate(selectedPath)
    if (!block) {
      return null
    }
    const disabled = BLOCK_OPERATIONS.filter((op) => !canApply(op, block.index, block.count))
    return { disabled, element: block.element, path: block.path }
  }

  const insertButtons = (): InsertButton[] => {
    if (!onInsert || !canInsert()) {
      return []
    }
    const buttons: InsertButton[] = []
    // Before and after the hovered Block, or the selected one when nothing is hovered.
    const anchorPath = hoverPath ?? selectedPath
    const anchor = anchorPath && !isBusy(anchorPath) ? findBlock(doc, anchorPath) : null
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
      if (!isPath(zonePath) || blocksOf(zone).length > 0 || isBusy(zonePath)) {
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

  /** Where the current errors show, re-resolved against the page (and skipping busy zones). */
  const errorMarks = () => {
    const paths = errorPaths.filter((path) => !isBusy(path))
    if (paths.length === 0) {
      return { blocks: [], fields: [] }
    }
    const blocks = [...errorsByBlock(paths, (path) => Boolean(findBlock(doc, path)))].map(
      ([path, count]) => ({ count, element: findBlock(doc, path)!, path }),
    )
    const errored = new Set(paths)
    const fields = [...doc.querySelectorAll<HTMLElement>(`[${FIELD_ATTR}]`)]
      .map((element) => ({ element, path: element.getAttribute(FIELD_ATTR) ?? '' }))
      .filter(({ path }) => errored.has(path))
    return { blocks, fields }
  }

  const draw = () => {
    frame = null
    settle()
    overlay.drawErrors(errorMarks())
    overlay.draw('selected', target(selectedPath))
    overlay.draw(
      'hover',
      hoverPath === selectedPath || isBusy(hoverPath) ? null : target(hoverPath),
    )
    const editing = editingField()
    overlay.draw('editing', editing ? fieldTarget(editing) : null)
    overlay.draw(
      'field',
      hoverField && hoverField !== editing && hoverField.isConnected
        ? fieldTarget(hoverField)
        : null,
    )
    overlay.drawInserts(insertButtons())
    overlay.drawToolbar(toolbar())
    overlay.drawRemovals(changes.flatMap((c) => (c.removing ? [c.removing] : [])))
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

  const fieldTarget = (element: HTMLElement) => ({
    element,
    label: '',
    path: element.getAttribute(FIELD_ATTR) ?? '',
  })

  /** The Field Marker around `target` that belongs to `block` (or to no Block), if any. */
  const fieldAt = (target: EventTarget | null, block: HTMLElement | null) => {
    const marker = closestField(target)
    return marker && (block ? block.contains(marker) : !closestBlock(marker)) ? marker : null
  }

  const pathOf = (element: HTMLElement | null) => {
    const path = element?.getAttribute(BLOCK_ATTR)
    return isPath(path) ? path : null
  }

  const onClick = (event: MouseEvent) => {
    const block = closestBlock(event.target)
    const path = pathOf(block)
    const marker = onFieldClick ? fieldAt(event.target, block) : null
    // Clicks inside the field being typed into just move the caret.
    if ((!path && !marker) || (marker && marker === editingField())) {
      return
    }
    // Editing, not browsing: links and buttons inside Blocks don't fire.
    event.preventDefault()
    // Until the refresh lands, a busy zone's Paths are stale: picking one could select the wrong
    // Block in the Form Column, or edit the wrong field.
    if (isBusy(path) || isBusy(marker?.getAttribute(FIELD_ATTR) ?? null)) {
      return
    }
    if (path) {
      selectedPath = path
      schedule()
      onSelect(path)
    }
    if (marker) {
      onFieldClick?.(marker, { x: event.clientX, y: event.clientY })
    }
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
    const block = closestBlock(event.target)
    const path = pathOf(block)
    const marker = onFieldClick ? fieldAt(event.target, block) : null
    const field = marker && !isBusy(marker.getAttribute(FIELD_ATTR)) ? marker : null
    if (path !== hoverPath || field !== hoverField) {
      hoverPath = path
      hoverField = field
      schedule()
    }
  }
  const onPointerLeave = () => {
    hoverPath = null
    hoverField = null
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
    errors: (paths) => {
      errorPaths = paths.filter(isPath)
      schedule()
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
      for (const change of changes) {
        change.cleanup?.()
      }
      changes.length = 0
      overlay.destroy()
    },
    overlay,
    placeholder: (zonePath, index, label) => {
      const zone = isPath(zonePath) ? findDropZone(doc, zonePath) : null
      if (!zone) {
        return
      }
      const path = joinPath(zonePath, index)
      const blocksBefore = blocksOf(zone).length
      const element = insertPlaceholder(doc, zone, index, label)
      track({
        cleanup: () => element.remove(),
        element,
        label,
        path,
        settled: () => !zone.isConnected || blocksOf(zone).length > blocksBefore,
        until: Date.now() + PENDING_TIMEOUT_MS,
        zonePath,
      })
    },
    redraw: schedule,
    select: (path, reveal = false) => {
      selectedPath = path && isPath(path) ? path : null
      if (reveal && selectedPath) {
        const element = target(selectedPath)?.element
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
