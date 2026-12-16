import { type BridgeSession, createBridgeSession, PROTOCOL_VERSION } from '../protocol'
import { createInlineEditor } from './inline-editor'
import { createSelectionController } from './selection'

export type StartBridgeOptions = {
  /** The admin's origin; messages from anywhere else are ignored. */
  adminOrigin: string
  /** Re-renders the page from the server (Next.js `router.refresh`). */
  refresh: () => void
  /** For tests. Defaults to the global `window`. */
  win?: Pick<Window, 'addEventListener' | 'parent' | 'removeEventListener'> & {
    document: Document
  }
}

/**
 * The Bridge's runtime, loaded only inside the admin's Canvas iframe. Connects to the Editor
 * Pane, refreshes the page when asked, and keeps the Selection in sync with it, drawn by the
 * Overlay. Returns a function that disconnects and removes the Overlay.
 */
export function startBridge({
  adminOrigin,
  refresh,
  win = window,
}: StartBridgeOptions): () => void {
  const root = win.document.documentElement
  root.dataset.onpageBridge = String(PROTOCOL_VERSION)

  // The session is created below; the Selection only reports to it after that.
  let session: BridgeSession | null = null
  // A refresh re-renders the page under the caret; while an Inline Field has focus, refreshes
  // wait until it loses it, then run once.
  let heldRefresh = false
  const runRefresh = () => {
    selection.beforeRefresh()
    refresh()
  }
  const inline = createInlineEditor({
    doc: win.document,
    onPatch: (path, value) => session?.patch(path, value),
    onRequest: (path, text) => session?.edit(path, text) ?? false,
    onStop: () => {
      selection.redraw()
      if (heldRefresh) {
        heldRefresh = false
        runRefresh()
      }
    },
  })
  const selection = createSelectionController({
    canInsert: () => Boolean(session?.adminCapabilities?.includes('insert')),
    canOperate: () => Boolean(session?.adminCapabilities?.includes('operation')),
    doc: win.document,
    editingField: () => inline.active?.element ?? null,
    onFieldClick: (element, point) => {
      if (session?.adminCapabilities?.includes('inline')) {
        inline.request(element, point)
      }
    },
    onInsert: (zonePath, index) => session?.insert(zonePath, index),
    onOperate: (op, path) => session?.operate(op, path) ?? false,
    onSelect: (path) => session?.select(path),
  })

  session = createBridgeSession({
    onConnect: () => {
      root.dataset.onpageBridgeConnected = ''
      selection.redraw()
    },
    onErrors: (paths) => selection.errors(paths),
    onEditable: (path, check) => {
      inline.answer(path, check)
      selection.redraw()
    },
    onRefresh: () => {
      if (inline.active) {
        heldRefresh = true
      } else {
        runRefresh()
      }
    },
    onPlaceholder: (zonePath, index, label) => selection.placeholder(zonePath, index, label),
    onSelect: (path, reveal) => selection.select(path, reveal),
    onReject: (reason, data) => {
      if (process.env.NODE_ENV !== 'production') {
        console.warn(`[payload-onpage] Bridge ignored a ${reason} message`, data)
      }
    },
    peer: () => win.parent,
    peerOrigin: adminOrigin,
    self: win,
  })

  return () => {
    session?.close()
    inline.destroy()
    selection.destroy()
    delete root.dataset.onpageBridge
    delete root.dataset.onpageBridgeConnected
  }
}
