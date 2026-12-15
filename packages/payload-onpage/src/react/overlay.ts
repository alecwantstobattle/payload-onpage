/**
 * The Overlay: editing chrome drawn over the Canvas from inside it (ADR-0005). It lives in a
 * shadow root on a custom element, so the site's CSS can't reach it and its CSS can't reach the
 * site. Only its buttons take pointer events; everything else lets clicks through to the page.
 */

export const OVERLAY_TAG = 'onpage-overlay'

export type OutlineKind = 'hover' | 'selected'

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

export type Overlay = {
  destroy(): void
  /** Draws (or hides, for null) one outline around `element`. */
  draw(kind: OutlineKind, target: { element: Element; label: string; path: string } | null): void
  /** Shows exactly these "+" buttons. */
  drawInserts(buttons: InsertButton[]): void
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
.outline[data-onpage-outline='hover'] .label { display: none; }
.outline[data-onpage-at-top] .label { transform: none; border-radius: 0 0 3px 0; }
.insert {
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
`

export function createOverlay(
  doc: Document,
  { onInsert }: { onInsert?: (zonePath: string, index: number) => void } = {},
): Overlay {
  const host = doc.createElement(OVERLAY_TAG)
  host.setAttribute('style', HOST_STYLE)
  const root = host.attachShadow({ mode: 'open' })

  const style = doc.createElement('style')
  style.textContent = CSS
  root.append(style)

  const outlines = {} as Record<OutlineKind, { box: HTMLElement; label: HTMLElement }>
  for (const kind of ['hover', 'selected'] as const) {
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

  // "+" buttons are pooled and reused frame to frame.
  const inserts: HTMLButtonElement[] = []
  root.addEventListener('click', (event) => {
    const button = (event.target as Element | null)?.closest?.('[data-onpage-insert]')
    if (button instanceof HTMLElement) {
      event.preventDefault()
      event.stopPropagation()
      onInsert?.(button.dataset.zone ?? '', Number(button.dataset.index))
    }
  })

  // Outside <body>'s React tree, so page re-renders never touch it.
  doc.documentElement.append(host)

  return {
    destroy: () => host.remove(),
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
      box.style.transform = `translate(${rect.left}px, ${rect.top}px)`
      box.style.width = `${rect.width}px`
      box.style.height = `${rect.height}px`
      box.toggleAttribute('data-onpage-at-top', rect.top < 20)
      label.textContent = target.label
    },
    root,
  }
}
