/**
 * The Overlay: editing chrome drawn over the Canvas from inside it (ADR-0005). It lives in a
 * shadow root on a custom element, so the site's CSS can't reach it and its CSS can't reach the
 * site. It never takes pointer events; clicks go through to the page.
 */

export const OVERLAY_TAG = 'onpage-overlay'

export type OutlineKind = 'hover' | 'selected'

export type Overlay = {
  destroy(): void
  /** Draws (or hides, for null) one outline around `element`. */
  draw(kind: OutlineKind, target: { element: Element; label: string; path: string } | null): void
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
`

export function createOverlay(doc: Document): Overlay {
  const host = doc.createElement(OVERLAY_TAG)
  host.setAttribute('style', HOST_STYLE)
  host.setAttribute('aria-hidden', 'true')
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
    const label = doc.createElement('span')
    label.className = 'label'
    box.append(label)
    root.append(box)
    outlines[kind] = { box, label }
  }

  // Outside <body>'s React tree, so page re-renders never touch it.
  doc.documentElement.append(host)

  return {
    destroy: () => host.remove(),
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
