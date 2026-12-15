import { useRouter } from 'next/navigation'
import { useEffect, useRef } from 'react'

export type OnpageBridgeProps = {
  /** Origin of the Payload admin. Defaults to the page's own origin (same Next.js app). */
  adminOrigin?: string
}

/**
 * Connects the page to the Editor Pane when it is shown in the admin's Canvas. Render it only in
 * draft mode (`{isEnabled && <OnpageBridge />}`), so public visitors download none of it.
 * Outside an iframe it does nothing; inside one it lazy-loads the Bridge runtime.
 */
export function OnpageBridge({ adminOrigin }: OnpageBridgeProps) {
  const router = useRouter()
  const routerRef = useRef(router)
  useEffect(() => {
    routerRef.current = router
  }, [router])

  useEffect(() => {
    if (window.parent === window) {
      return
    }
    let cancelled = false
    let stop: (() => void) | undefined
    void import('payload-onpage/react/bridge-runtime').then(({ startBridge }) => {
      if (!cancelled) {
        stop = startBridge({
          adminOrigin: adminOrigin ?? window.location.origin,
          refresh: () => routerRef.current.refresh(),
        })
      }
    })
    return () => {
      cancelled = true
      stop?.()
    }
  }, [adminOrigin])

  return null
}
