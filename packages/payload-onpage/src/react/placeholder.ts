import { blocksOf } from '../markers'

export const PLACEHOLDER_TAG = 'onpage-placeholder'

const CSS = `
:host {
  all: initial !important;
  display: block !important;
  box-sizing: border-box !important;
  margin: 16px 0 !important;
}
.box {
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
  border: 2px dashed #93c5fd;
  border-radius: 6px;
  background: repeating-linear-gradient(-45deg, #eff6ff, #eff6ff 12px, #dbeafe 12px, #dbeafe 24px);
  background-size: 200% 200%;
  animation: shimmer 1.2s linear infinite;
  color: #1e40af;
  font: 500 14px/1.4 system-ui, -apple-system, 'Segoe UI', sans-serif;
}
@keyframes shimmer { to { background-position: 34px 0; } }
@media (prefers-reduced-motion: reduce) { .box { animation: none; } }
`

/**
 * Puts a Placeholder at `index` among `zone`'s Blocks: a stand-in for a Block that was just added
 * but isn't rendered yet. It sits in the page (so content moves aside for it, as it will for the
 * real Block) with its look isolated in a shadow root. Removing it is the caller's job.
 */
export function insertPlaceholder(
  doc: Document,
  zone: Element,
  index: number,
  label: string,
): HTMLElement {
  const host = doc.createElement(PLACEHOLDER_TAG)
  host.setAttribute('role', 'status')
  host.dataset.onpageLabel = label
  const root = host.attachShadow({ mode: 'open' })
  const style = doc.createElement('style')
  style.textContent = CSS
  const box = doc.createElement('div')
  box.className = 'box'
  box.textContent = `Adding ${label}…`
  root.append(style, box)

  const blocks = blocksOf(zone)
  const before = blocks[index]
  if (before) {
    before.before(host)
  } else if (blocks.length > 0) {
    blocks[blocks.length - 1]!.after(host)
  } else {
    zone.append(host)
  }
  return host
}
