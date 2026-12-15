import { createBridgeSession, PROTOCOL_VERSION } from '../protocol'

export type StartBridgeOptions = {
  /** The admin's origin; messages from anywhere else are ignored. */
  adminOrigin: string
  /** Re-renders the page from the server (Next.js `router.refresh`). */
  refresh: () => void
  /** For tests. Defaults to the global `window`. */
  win?: Pick<Window, 'addEventListener' | 'parent' | 'removeEventListener'> & {
    document?: Pick<Document, 'documentElement'>
  }
}

/**
 * The Bridge's runtime, loaded only inside the admin's Canvas iframe. Connects to the Editor
 * Pane and refreshes the page when asked. Returns a function that disconnects.
 */
export function startBridge({
  adminOrigin,
  refresh,
  win = window,
}: StartBridgeOptions): () => void {
  const root = win.document?.documentElement
  if (root) {
    root.dataset.onpageBridge = String(PROTOCOL_VERSION)
  }

  const session = createBridgeSession({
    onConnect: () => {
      if (root) {
        root.dataset.onpageBridgeConnected = ''
      }
    },
    onRefresh: refresh,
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
    session.close()
    if (root) {
      delete root.dataset.onpageBridge
      delete root.dataset.onpageBridgeConnected
    }
  }
}
