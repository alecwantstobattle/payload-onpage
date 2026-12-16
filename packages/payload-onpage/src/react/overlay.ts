/**
 * The Overlay: editing chrome drawn over the Canvas from inside it (ADR-0005). It lives in a
 * shadow root on a custom element, so the site's CSS can't reach it and its CSS can't reach the
 * site. Only its buttons take pointer events; everything else lets clicks through to the page.
 */

import type { BlockOperation } from '../path'

export const OVERLAY_TAG = 'onpage-overlay'

/** `field`: a hovered Field Marker. `editing`: the Inline Field being typed into. */
export type OutlineKind = 'editing' | 'field' | 'hover' | 'selected'

/** A "+" button: adds a Block to the Drop Zone at `zonePath`, at `index`. */
export type InsertButton = {
  index: number
  /** `edge`: on a Block's top or bottom edge. `empty`: an empty Drop Zone. */
  kind: 'edge' | 'empty'
  /** Viewport coordinates of the button's centre. */
  x: number
  y: number
  zonePath: string
}

/** The toolbar on the selected Block. `disabled` lists the operations that can't apply. */
export type Toolbar = { disabled: BlockOperation[]; element: Element; path: string }

/** Validation errors: Blocks holding `count` errors, and Field Markers whose field has one. */
export type ErrorMarks = {
  blocks: { count: number; element: Element; path: string }[]
  fields: { element: Element; path: string }[]
}

export type Overlay = {
  destroy(): void
  /** Draws (or hides, for null) one outline around `element`. */
  draw(kind: OutlineKind, target: { element: Element; label: string; path: string } | null): void
  /** Outlines exactly these errored Blocks (with a count badge) and Field Markers. */
  drawErrors(marks: ErrorMarks): void
  /** Shows exactly these "+" buttons. */
  drawInserts(buttons: InsertButton[]): void
  /** Dims exactly these Blocks: deleted, waiting for the refresh to take them away. */
  drawRemovals(elements: Element[]): void
  /** Shows (or hides, for null) the toolbar on the selected Block. */
  drawToolbar(toolbar: null | Toolbar): void
  /** The Overlay's host element, the target of page events that land on its buttons. */
  readonly host: HTMLElement
  readonly root: ShadowRoot
}

const HOST_STYLE = [
  'all: initial',
  'position: fixed',
  'inset: 0',
  'pointer-events: none',
  'z-index: 2147483647',
  'display: block',
  'contain: layout style',
].join(';')

// For !important declarations the shadow root's own rules beat the page's, so even a site rule
// like `* { … !important }` (which matches the host element) can't restyle the Overlay or leak
// inherited values (font, color) into it.
const CSS = `
:host {
  all: initial !important;
  position: fixed !important;
  inset: 0 !important;
  pointer-events: none !important;
  z-index: 2147483647 !important;
  display: block !important;
  contain: layout style !important;
}
.outline {
  z-index: 1;
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  pointer-events: none;
  border-radius: 2px;
}
.outline[hidden] { display: none; }
.outline[data-onpage-outline='hover'] { outline: 1px dashed #3b82f6; outline-offset: -1px; }
.outline[data-onpage-outline='selected'] { outline: 2px solid #2563eb; outline-offset: -2px; }
.label {
  position: absolute;
  top: 0;
  left: 0;
  transform: translateY(-100%);
  padding: 2px 6px;
  border-radius: 3px 3px 0 0;
  background: #2563eb;
  color: #fff;
  font: 500 11px/16px system-ui, -apple-system, 'Segoe UI', sans-serif;
  white-space: nowrap;
}
.outline[data-onpage-outline='field'] { outline: 1px dashed #60a5fa; outline-offset: 2px; }
.outline[data-onpage-outline='editing'] { outline: 2px solid #60a5fa; outline-offset: 2px; }
.outline[data-onpage-outline='hover'] .label,
.outline[data-onpage-outline='field'] .label,
.outline[data-onpage-outline='editing'] .label { display: none; }
.outline[data-onpage-at-top] .label { transform: none; border-radius: 0 0 3px 0; }
.error {
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  pointer-events: none;
  border-radius: 2px;
}
.error[hidden] { display: none; }
.error[data-onpage-error-block] { outline: 2px solid #dc2626; outline-offset: -2px; }
.error[data-onpage-error-field] {
  outline: 2px solid #dc2626;
  outline-offset: 2px;
  background: rgb(220 38 38 / 0.08);
}
.badge {
  position: absolute;
  top: 0;
  right: 0;
  min-width: 18px;
  padding: 1px 6px;
  border-radius: 0 0 0 4px;
  background: #dc2626;
  color: #fff;
  font: 600 11px/16px system-ui, -apple-system, 'Segoe UI', sans-serif;
  text-align: center;
  white-space: nowrap;
}
.error[data-onpage-error-field] .badge { display: none; }
.insert {
  z-index: 2;
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  min-width: 24px;
  height: 24px;
  margin: 0;
  padding: 0 6px;
  border: 0;
  border-radius: 12px;
  background: #2563eb;
  color: #fff;
  font: 600 14px/1 system-ui, -apple-system, 'Segoe UI', sans-serif;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
  cursor: pointer;
  pointer-events: auto;
  transform: translate(-50%, -50%);
}
.insert[hidden] { display: none; }
.insert:hover, .insert:focus-visible { background: #1d4ed8; outline: 2px solid #93c5fd; }
.insert[data-kind='empty'] { transform: translate(-50%, 0); padding: 0 10px; font-size: 12px; }
.toolbar {
  z-index: 2;
  position: fixed;
  top: 0;
  left: 0;
  display: flex;
  gap: 1px;
  padding: 2px;
  border-radius: 6px 6px 0 0;
  background: #2563eb;
  box-shadow: 0 1px 3px rgb(0 0 0 / 0.3);
  pointer-events: auto;
  transform: translate(-100%, -100%);
}
.toolbar[hidden] { display: none; }
.toolbar[data-onpage-at-top] { transform: translate(-100%, 0); border-radius: 0 0 0 6px; }
.toolbar button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin: 0;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: #fff;
  cursor: pointer;
}
.toolbar button:hover:not(:disabled), .toolbar button:focus-visible { background: #1d4ed8; }
.toolbar button:focus-visible { outline: 2px solid #93c5fd; outline-offset: -2px; }
.toolbar button:disabled { opacity: 0.4; cursor: default; }
.toolbar button[data-onpage-operation='delete']:hover:not(:disabled) { background: #dc2626; }
.toolbar svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
.removal {
  position: fixed;
  top: 0;
  left: 0;
  box-sizing: border-box;
  pointer-events: none;
  outline: 2px dashed #dc2626;
  outline-offset: -2px;
  background: rgb(255 255 255 / 0.6);
}
.removal[hidden] { display: none; }
`

const OPERATIONS: { icon: string; label: string; op: BlockOperation }[] = [
  { icon: '<path d="M8 13V3M3.5 7.5 8 3l4.5 4.5"/>', label: 'Move up', op: 'move-up' },
  { icon: '<path d="M8 3v10M3.5 8.5 8 13l4.5-4.5"/>', label: 'Move down', op: 'move-down' },
  {
    icon: '<rect x="2.5" y="2.5" width="8" height="8" rx="1.5"/><rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/>',
    label: 'Duplicate',
    op: 'duplicate',
  },
  {
    icon: '<path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5"/>',
    label: 'Delete',
    op: 'delete',
  },
]

export function createOverlay(
  doc: Document,
  {
    onInsert,
    onOperate,
  }: {
    onInsert?: (zonePath: string, index: number) => void
    onOperate?: (op: BlockOperation, path: string) => void
  } = {},
): Overlay {
  const host = doc.createElement(OVERLAY_TAG)
  host.setAttribute('style', HOST_STYLE)
  const root = host.attachShadow({ mode: 'open' })

  const style = doc.createElement('style')
  style.textContent = CSS
  root.append(style)

  const outlines = {} as Record<OutlineKind, { box: HTMLElement; label: HTMLElement }>
  for (const kind of ['hover', 'selected', 'field', 'editing'] as const) {
    const box = doc.createElement('div')
    box.className = 'outline'
    box.dataset.onpageOutline = kind
    box.hidden = true
    box.setAttribute('aria-hidden', 'true')
    const label = doc.createElement('span')
    label.className = 'label'
    box.append(label)
    root.append(box)
    outlines[kind] = { box, label }
  }

  const toolbar = doc.createElement('div')
  toolbar.className = 'toolbar'
  toolbar.dataset.onpageToolbar = ''
  toolbar.hidden = true
  toolbar.setAttribute('role', 'toolbar')
  toolbar.setAttribute('aria-label', 'Block actions')
  for (const { icon, label, op } of OPERATIONS) {
    const button = doc.createElement('button')
    button.type = 'button'
    button.dataset.onpageOperation = op
    button.setAttribute('aria-label', label)
    button.title = label
    button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true">${icon}</svg>`
    toolbar.append(button)
  }
  root.append(toolbar)

  // "+" buttons, removal and error boxes are pooled and reused frame to frame.
  const inserts: HTMLButtonElement[] = []
  const removals: HTMLElement[] = []
  const errors: { badge: HTMLElement; box: HTMLElement }[] = []
  root.addEventListener('click', (event) => {
    const target = event.target as Element | null
    const insert = target?.closest?.('[data-onpage-insert]')
    const operation = target?.closest?.('[data-onpage-operation]')
    if (insert instanceof HTMLElement) {
      event.preventDefault()
      event.stopPropagation()
      onInsert?.(insert.dataset.zone ?? '', Number(insert.dataset.index))
    } else if (operation instanceof HTMLButtonElement) {
      event.preventDefault()
      event.stopPropagation()
      const path = toolbar.dataset.onpagePath
      if (!operation.disabled && path) {
        onOperate?.(operation.dataset.onpageOperation as BlockOperation, path)
      }
    }
  })

  // Outside <body>'s React tree, so page re-renders never touch it.
  doc.documentElement.append(host)

  return {
    destroy: () => host.remove(),
    drawErrors: ({ blocks, fields }) => {
      const marks = [
        ...blocks.map((b) => ({ ...b, kind: 'block' as const })),
        ...fields.map((f) => ({ ...f, count: 0, kind: 'field' as const })),
      ]
      while (errors.length < marks.length) {
        const box = doc.createElement('div')
        box.className = 'error'
        box.setAttribute('aria-hidden', 'true')
        const badge = doc.createElement('span')
        badge.className = 'badge'
        box.append(badge)
        root.append(box)
        errors.push({ badge, box })
      }
      errors.forEach(({ badge, box }, i) => {
        const mark = marks[i]
        box.hidden = !mark
        box.toggleAttribute('data-onpage-error-block', mark?.kind === 'block')
        box.toggleAttribute('data-onpage-error-field', mark?.kind === 'field')
        if (!mark) {
          delete box.dataset.onpagePath
          return
        }
        box.dataset.onpagePath = mark.path
        badge.textContent = mark.kind === 'block' ? String(mark.count) : ''
        badge.title = mark.count === 1 ? '1 error' : `${mark.count} errors`
        place(box, mark.element.getBoundingClientRect())
      })
    },
    drawInserts: (buttons) => {
      while (inserts.length < buttons.length) {
        const button = doc.createElement('button')
        button.type = 'button'
        button.className = 'insert'
        button.dataset.onpageInsert = ''
        root.append(button)
        inserts.push(button)
      }
      inserts.forEach((button, i) => {
        const spec = buttons[i]
        if (!spec) {
          button.hidden = true
          return
        }
        button.hidden = false
        button.dataset.zone = spec.zonePath
        button.dataset.index = String(spec.index)
        button.dataset.kind = spec.kind
        button.textContent = spec.kind === 'empty' ? '+ Add block' : '+'
        button.setAttribute('aria-label', `Add a block at position ${spec.index + 1}`)
        button.title = 'Add a block here'
        button.style.left = `${spec.x}px`
        button.style.top = `${spec.y}px`
      })
    },
    drawRemovals: (elements) => {
      while (removals.length < elements.length) {
        const box = doc.createElement('div')
        box.className = 'removal'
        box.dataset.onpageRemoval = ''
        box.setAttribute('aria-hidden', 'true')
        root.append(box)
        removals.push(box)
      }
      removals.forEach((box, i) => {
        const element = elements[i]
        box.hidden = !element
        if (element) {
          place(box, element.getBoundingClientRect())
        }
      })
    },
    drawToolbar: (spec) => {
      if (!spec) {
        toolbar.hidden = true
        delete toolbar.dataset.onpagePath
        return
      }
      const rect = spec.element.getBoundingClientRect()
      toolbar.hidden = false
      toolbar.dataset.onpagePath = spec.path
      toolbar.style.left = `${rect.right}px`
      toolbar.style.top = `${rect.top}px`
      toolbar.toggleAttribute('data-onpage-at-top', rect.top < 30)
      for (const button of toolbar.querySelectorAll<HTMLButtonElement>('button')) {
        button.disabled = spec.disabled.includes(button.dataset.onpageOperation as BlockOperation)
      }
    },
    host,
    draw: (kind, target) => {
      const { box, label } = outlines[kind]
      if (!target) {
        box.hidden = true
        delete box.dataset.onpagePath
        return
      }
      const rect = target.element.getBoundingClientRect()
      box.hidden = false
      box.dataset.onpagePath = target.path
      place(box, rect)
      box.toggleAttribute('data-onpage-at-top', rect.top < 20)
      label.textContent = target.label
    },
    root,
  }
}

function place(box: HTMLElement, rect: DOMRect) {
  box.style.transform = `translate(${rect.left}px, ${rect.top}px)`
  box.style.width = `${rect.width}px`
  box.style.height = `${rect.height}px`
}
