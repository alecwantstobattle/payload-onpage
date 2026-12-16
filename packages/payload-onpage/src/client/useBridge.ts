import { useCallback, useEffect, useRef, useState } from 'react'

import type { InlineCheck } from '../inline'
import type { BlockOperation } from '../path'

import { type AdminSession, createAdminSession } from '../protocol'

export type BridgeConnection = {
  /** True once the Bridge in the Canvas has completed the handshake. */
  connected: boolean
  /** Shows these fields' validation errors on the Canvas (an empty list clears them). */
  errors: (paths: readonly string[]) => void
  /** Shows a Placeholder on the Canvas where a Block was just added. */
  placeholder: (zonePath: string, index: number, label: string) => void
  /** Re-renders the Canvas after a save. */
  refresh: () => void
  /** Shows the Selection on the Canvas; `reveal` scrolls the Block into view. */
  select: (path: null | string, options?: { reveal?: boolean }) => void
}

export type BridgeEvents = {
  /** The Bridge connected (again, after the Canvas reloads or navigates). */
  onConnect?: () => void
  /** The editor clicked a Field Marker on the Canvas; says whether it can be edited in place. */
  onEdit?: (path: string, text: null | string) => InlineCheck
  /** The editor clicked a "+" button on the Canvas. */
  onInsert?: (zonePath: string, index: number) => void
  /** The editor used the toolbar on the Canvas to move, duplicate or delete a Block. */
  onOperation?: (op: BlockOperation, path: string) => void
  /** The editor typed into an Inline Field on the Canvas. */
  onPatch?: (path: string, value: string) => void
  /** The editor selected a Block on the Canvas. */
  onSelect?: (path: null | string) => void
}

/** The Editor Pane's end of the protocol, talking to the Bridge inside the Canvas iframe. */
export function useBridge(
  iframeRef: React.RefObject<HTMLIFrameElement | null>,
  url: null | string | undefined,
  events: BridgeEvents = {},
): BridgeConnection {
  const sessionRef = useRef<AdminSession | null>(null)
  const eventsRef = useRef(events)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    eventsRef.current = events
  })

  useEffect(() => {
    if (!url) {
      return
    }
    const session = createAdminSession({
      onConnect: () => {
        setConnected(true)
        eventsRef.current.onConnect?.()
      },
      onReject: (reason, data) => {
        if (process.env.NODE_ENV !== 'production') {
          console.warn(`[payload-onpage] Editor Pane ignored a ${reason} message`, data)
        }
      },
      onEdit: (path, text) => {
        const check = eventsRef.current.onEdit?.(path, text)
        session.editable(path, check ?? { ok: false, reason: 'unsupported' })
      },
      onInsert: (zonePath, index) => eventsRef.current.onInsert?.(zonePath, index),
      onOperation: (op, path) => eventsRef.current.onOperation?.(op, path),
      onPatch: (path, value) => eventsRef.current.onPatch?.(path, value),
      onSelect: (path) => eventsRef.current.onSelect?.(path),
      peer: () => iframeRef.current?.contentWindow,
      peerOrigin: new URL(url, window.location.href).origin,
      self: window,
    })
    sessionRef.current = session
    return () => {
      session.close()
      sessionRef.current = null
      setConnected(false)
    }
  }, [iframeRef, url])

  const refresh = useCallback(() => {
    if (sessionRef.current?.refresh() || !url) {
      return
    }
    // No Bridge on this page: fall back to Payload's stock event, which RefreshRouteOnSave handles.
    iframeRef.current?.contentWindow?.postMessage(
      { type: 'payload-document-event' },
      new URL(url, window.location.href).origin,
    )
  }, [iframeRef, url])

  const select = useCallback((path: null | string, options?: { reveal?: boolean }) => {
    sessionRef.current?.select(path, options)
  }, [])

  const errors = useCallback((paths: readonly string[]) => {
    sessionRef.current?.errors(paths)
  }, [])

  const placeholder = useCallback((zonePath: string, index: number, label: string) => {
    sessionRef.current?.placeholder(zonePath, index, label)
  }, [])

  return { connected, errors, placeholder, refresh, select }
}
