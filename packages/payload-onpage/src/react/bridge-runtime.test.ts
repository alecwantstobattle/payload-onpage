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
      <div data-onpage-block="layout.1" data-onpage-block-type="cta"><p id="b">B</p><h3 id="h" data-onpage-field="layout.1.heading">Hi</h3></div>
    </div>`
  const { admin, canvas } = linkedWindows('https://site.test')
  const root = document.documentElement
  const win = Object.assign(canvas, { document }) as never
  const refresh = vi.fn()
  const stop = startBridge({ adminOrigin: admin.origin, refresh, win })
  stopBridge = stop
  const welcome = (
    capabilities = ['errors', 'inline', 'insert', 'operation', 'refresh', 'select'],
  ) => deliver(canvas, createMessage('welcome', { capabilities }), admin.origin, admin)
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
      capabilities: ['errors', 'inline', 'insert', 'operation', 'refresh', 'select'],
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

  describe('Inline Fields', () => {
    function editHeading() {
      const ctx = setup()
      ctx.welcome()
      const heading = document.getElementById('h')!
      heading.click()
      const answer = (check: object) =>
        deliver(
          ctx.canvas,
          createMessage('editable', { path: 'layout.1.heading', ...check } as never),
          ctx.admin.origin,
          ctx.admin,
        )
      return { ...ctx, answer, heading }
    }

    it('selects the Block and asks the admin about a clicked Field Marker', () => {
      const { admin } = editHeading()
      expect(admin.sent.slice(-2).map((s) => s.message)).toMatchObject([
        { path: 'layout.1', type: 'select' },
        { path: 'layout.1.heading', text: 'Hi', type: 'edit' },
      ])
    })

    it('sends what the editor types once the admin agrees', () => {
      const { admin, answer, heading } = editHeading()
      answer({ multiline: false, ok: true })
      expect(heading.hasAttribute('contenteditable')).toBe(true)
      heading.firstChild!.nodeValue = 'Hi!'
      heading.dispatchEvent(new Event('input'))
      expect(admin.sent.at(-1)?.message).toMatchObject({
        path: 'layout.1.heading',
        type: 'patch',
        value: 'Hi!',
      })
    })

    it('holds refreshes while an Inline Field has focus, then refreshes once on blur', () => {
      const { admin, answer, canvas, heading, refresh } = editHeading()
      answer({ multiline: false, ok: true })
      deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
      deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
      expect(refresh).not.toHaveBeenCalled()
      heading.blur()
      expect(refresh).toHaveBeenCalledOnce()
      deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
      expect(refresh).toHaveBeenCalledTimes(2)
    })

    it('does not refresh on blur if nothing came in while editing', () => {
      const { answer, heading, refresh } = editHeading()
      answer({ multiline: false, ok: true })
      heading.blur()
      expect(refresh).not.toHaveBeenCalled()
    })

    it('stays read-only when the admin refuses', () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {})
      const { answer, heading } = editHeading()
      answer({ ok: false, reason: 'mismatch' })
      expect(heading.hasAttribute('contenteditable')).toBe(false)
      vi.restoreAllMocks()
    })

    it('does not ask an admin without the inline capability', () => {
      const { admin, welcome } = setup()
      welcome(['insert', 'operation', 'refresh', 'select'])
      document.getElementById('h')!.click()
      expect(admin.sent.map((s) => (s.message as { type: string }).type)).not.toContain('edit')
    })

    it('stops editing when the Bridge stops', () => {
      const { answer, heading, stop } = editHeading()
      answer({ multiline: false, ok: true })
      stop()
      stopBridge = null
      expect(heading.hasAttribute('contenteditable')).toBe(false)
    })
  })

  describe('validation errors', () => {
    const errorsOf = () => {
      const root = document.querySelector(OVERLAY_TAG)!.shadowRoot!
      const visible = (selector: string) =>
        [...root.querySelectorAll<HTMLElement>(selector)].filter((el) => !el.hidden)
      return {
        blocks: visible('[data-onpage-error-block]').map((el) => [
          el.dataset.onpagePath,
          el.textContent,
        ]),
        fields: visible('[data-onpage-error-field]').map((el) => el.dataset.onpagePath),
      }
    }
    const sendErrors = (paths: string[]) => {
      const { admin, canvas } = env!
      deliver(canvas, createMessage('errors', { paths }), admin.origin, admin)
    }
    let env: ReturnType<typeof setup> | null = null

    it('outlines each errored Block with its count and highlights errored Field Markers', async () => {
      env = setup()
      env.welcome()
      sendErrors(['layout.1.heading', 'layout.1.body', 'title'])
      await nextFrame()
      expect(errorsOf()).toEqual({ blocks: [['layout.1', '2']], fields: ['layout.1.heading'] })
    })

    it('clears them when the admin sends an empty list', async () => {
      env = setup()
      env.welcome()
      sendErrors(['layout.0.title'])
      await nextFrame()
      expect(errorsOf().blocks).toEqual([['layout.0', '1']])
      sendErrors([])
      await nextFrame()
      expect(errorsOf()).toEqual({ blocks: [], fields: [] })
    })

    it('shows nothing for errors outside every Block without a Field Marker', async () => {
      env = setup()
      env.welcome()
      sendErrors(['title'])
      await nextFrame()
      expect(errorsOf()).toEqual({ blocks: [], fields: [] })
    })
  })
})
