import { describe, expect, it, vi } from 'vitest'

import { createMessage } from '../protocol'
import { deliver, linkedWindows } from '../protocol/test-utils'
import { startBridge } from './bridge-runtime'

function setup() {
  const { admin, canvas } = linkedWindows('https://site.test')
  const root = { dataset: {} as Record<string, string> }
  const win = Object.assign(canvas, { document: { documentElement: root } }) as never
  const refresh = vi.fn()
  const stop = startBridge({ adminOrigin: admin.origin, refresh, win })
  return { admin, canvas, refresh, root, stop }
}

describe('startBridge', () => {
  it('says hello to the admin, marks the page and connects on welcome', () => {
    const { admin, root } = setup()
    expect(admin.sent[0]?.message).toMatchObject({ type: 'hello', capabilities: ['refresh'] })
    expect(root.dataset.onpageBridge).toBe('1')
    expect(root.dataset.onpageBridgeConnected).toBeUndefined()
  })

  it('refreshes the page when the admin asks', () => {
    const { admin, canvas, refresh, root } = setup()
    deliver(canvas, createMessage('welcome', { capabilities: ['refresh'] }), admin.origin, admin)
    expect(root.dataset.onpageBridgeConnected).toBe('')
    deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('ignores refresh requests from other origins', () => {
    const { admin, canvas, refresh } = setup()
    deliver(canvas, createMessage('refresh', {}), 'https://evil.test', admin)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('cleans up when stopped', () => {
    const { admin, canvas, refresh, root, stop } = setup()
    stop()
    deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
    expect(refresh).not.toHaveBeenCalled()
    expect(root.dataset.onpageBridge).toBeUndefined()
  })
})
