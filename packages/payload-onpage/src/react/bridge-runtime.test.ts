// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createMessage } from '../protocol'
import { deliver, linkedWindows } from '../protocol/test-utils'
import { startBridge } from './bridge-runtime'
import { OVERLAY_TAG } from './overlay'

let stopBridge: (() => void) | null = null

function setup() {
  document.body.innerHTML = `
    <div data-onpage-drop-zone="layout" data-onpage-allowed="content cta">
      <div data-onpage-block="layout.0" data-onpage-block-type="content"><p id="a">A</p></div>
      <div data-onpage-block="layout.1" data-onpage-block-type="cta"><p id="b">B</p></div>
    </div>`
  const { admin, canvas } = linkedWindows('https://site.test')
  const root = document.documentElement
  const win = Object.assign(canvas, { document }) as never
  const refresh = vi.fn()
  const stop = startBridge({ adminOrigin: admin.origin, refresh, win })
  stopBridge = stop
  const welcome = (capabilities = ['insert', 'operation', 'refresh', 'select']) =>
    deliver(canvas, createMessage('welcome', { capabilities }), admin.origin, admin)
  return { admin, canvas, refresh, root, stop, welcome }
}

const nextFrame = () => new Promise((resolve) => setTimeout(resolve, 40))

afterEach(() => {
  stopBridge?.()
  stopBridge = null
})

describe('startBridge', () => {
  it('says hello to the admin, marks the page and connects on welcome', () => {
    const { admin, root, welcome } = setup()
    expect(admin.sent[0]?.message).toMatchObject({
      capabilities: ['insert', 'operation', 'refresh', 'select'],
      type: 'hello',
    })
    expect(root.dataset.onpageBridge).toBe('1')
    expect(root.dataset.onpageBridgeConnected).toBeUndefined()
    welcome()
    expect(root.dataset.onpageBridgeConnected).toBe('')
  })

  it('refreshes the page when the admin asks', () => {
    const { admin, canvas, refresh, welcome } = setup()
    welcome()
    deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('ignores refresh requests from other origins', () => {
    const { admin, canvas, refresh } = setup()
    deliver(canvas, createMessage('refresh', {}), 'https://evil.test', admin)
    expect(refresh).not.toHaveBeenCalled()
  })

  it('reports a Block clicked on the Canvas to an admin that can select', () => {
    const { admin, welcome } = setup()
    welcome()
    document.getElementById('b')!.click()
    expect(admin.sent.at(-1)?.message).toMatchObject({ path: 'layout.1', type: 'select' })
  })

  it('does not report selections to an admin without the select capability', () => {
    const { admin, welcome } = setup()
    welcome(['refresh'])
    const before = admin.sent.length
    document.getElementById('b')!.click()
    expect(admin.sent).toHaveLength(before)
  })

  it('outlines the Selection the admin sends', async () => {
    const { admin, canvas, welcome } = setup()
    welcome()
    deliver(canvas, createMessage('select', { path: 'layout.0' }), admin.origin, admin)
    await nextFrame()
    const outline = document
      .querySelector(OVERLAY_TAG)!
      .shadowRoot!.querySelector<HTMLElement>('[data-onpage-outline="selected"]')!
    expect(outline.hidden).toBe(false)
    expect(outline.dataset.onpagePath).toBe('layout.0')
  })

  it('asks the admin to insert when a "+" button is clicked, once the admin can insert', async () => {
    const { admin, welcome } = setup()
    const buttons = () =>
      document
        .querySelector(OVERLAY_TAG)!
        .shadowRoot!.querySelectorAll<HTMLElement>('[data-onpage-insert]:not([hidden])')

    document.getElementById('b')!.dispatchEvent(new Event('pointerover', { bubbles: true }))
    await nextFrame()
    expect(buttons()).toHaveLength(0)

    welcome()
    await nextFrame()
    expect([...buttons()].map((b) => b.dataset.index)).toEqual(['1', '2'])
    buttons()[1]!.click()
    expect(admin.sent.at(-1)?.message).toMatchObject({ index: 2, path: 'layout', type: 'insert' })
  })

  it('shows a Placeholder the admin asks for', () => {
    const { admin, canvas, welcome } = setup()
    welcome()
    deliver(
      canvas,
      createMessage('placeholder', { index: 1, label: 'Call to Action', path: 'layout' }),
      admin.origin,
      admin,
    )
    expect(
      document
        .querySelector('onpage-placeholder')
        ?.nextElementSibling?.getAttribute('data-onpage-block'),
    ).toBe('layout.1')
    expect(document.querySelector('onpage-placeholder')?.getAttribute('data-onpage-label')).toBe(
      'Call to Action',
    )
  })

  it('cleans up when stopped', () => {
    const { admin, canvas, refresh, root, stop } = setup()
    stop()
    stopBridge = null
    deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
    expect(refresh).not.toHaveBeenCalled()
    expect(root.dataset.onpageBridge).toBeUndefined()
    expect(document.querySelector(OVERLAY_TAG)).toBeNull()
  })
})
