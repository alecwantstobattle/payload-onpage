// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'

import { createInlineEditor, type InlineEditor } from './inline-editor'

let editor: InlineEditor | null = null

function setup({ sent = true } = {}) {
  document.body.innerHTML = `
    <h2 id="heading" data-onpage-field="layout.0.heading">Hello world</h2>
    <p id="body" data-onpage-field="layout.0.body">Line one</p>
    <h3 id="bad" data-onpage-field="layout.0.x&quot;]">Nope</h3>`
  const onPatch = vi.fn()
  const onRequest = vi.fn(() => sent)
  const onStop = vi.fn()
  editor = createInlineEditor({ doc: document, onPatch, onRequest, onStop })
  const heading = document.getElementById('heading')!
  const body = document.getElementById('body')!
  return { body, editor, heading, onPatch, onRequest, onStop }
}

const point = { x: 0, y: 0 }

/** What the browser does as the editor types: changes the text, then fires `input`. */
function type(element: HTMLElement, text: string) {
  element.firstChild!.nodeValue = text
  element.dispatchEvent(new Event('input', { bubbles: true }))
}

const key = (element: HTMLElement, name: string) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, key: name })
  element.dispatchEvent(event)
  return event
}

function caretAt(element: HTMLElement, offset: number) {
  const range = document.createRange()
  range.setStart(element.firstChild!, offset)
  range.collapse(true)
  document.getSelection()!.removeAllRanges()
  document.getSelection()!.addRange(range)
}

afterEach(() => {
  editor?.destroy()
  editor = null
  vi.restoreAllMocks()
})

describe('createInlineEditor', () => {
  it('asks the admin about a clicked marker, with the text it shows', () => {
    const { editor, heading, onRequest } = setup()
    editor.request(heading, point)
    expect(onRequest).toHaveBeenCalledWith('layout.0.heading', 'Hello world')
    expect(heading.hasAttribute('contenteditable')).toBe(false)
  })

  it('reports an element it can’t read as null text', () => {
    const { editor, heading, onRequest } = setup()
    heading.innerHTML = 'Hello <em>world</em>'
    editor.request(heading, point)
    expect(onRequest).toHaveBeenCalledWith('layout.0.heading', null)
  })

  it('ignores markers whose Path is invalid', () => {
    const { editor, onRequest } = setup()
    editor.request(document.getElementById('bad')!, point)
    expect(onRequest).not.toHaveBeenCalled()
  })

  it('makes the element editable once the admin agrees, and focuses it', () => {
    const { editor, heading } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    expect(heading.getAttribute('contenteditable')).toMatch(/^(plaintext-only|true)$/)
    expect(heading.hasAttribute('data-onpage-editing')).toBe(true)
    expect(document.activeElement).toBe(heading)
    expect(editor.active).toEqual({ element: heading, path: 'layout.0.heading' })
  })

  it('sends each change of the text to the admin', () => {
    const { editor, heading, onPatch } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    type(heading, 'Hello world!')
    type(heading, 'Hello world!')
    type(heading, 'Hello')
    expect(onPatch.mock.calls).toEqual([
      ['layout.0.heading', 'Hello world!'],
      ['layout.0.heading', 'Hello'],
    ])
  })

  it('keeps React’s text node when editing replaces it, so a refresh can still update it', () => {
    const { editor, heading, onPatch } = setup()
    const reactNode = heading.firstChild
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    // Selecting everything and typing can leave the browser's own nodes behind.
    heading.replaceChildren(document.createTextNode('Bye'), document.createTextNode(' now'))
    heading.dispatchEvent(new Event('input'))
    expect(onPatch).toHaveBeenLastCalledWith('layout.0.heading', 'Bye now')
    expect(heading.childNodes).toHaveLength(1)
    expect(heading.firstChild).toBe(reactNode)
    expect(reactNode?.nodeValue).toBe('Bye now')
  })

  it('ignores an answer about another marker, or one that came too late', () => {
    const { editor, heading } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.body', { multiline: false, ok: true })
    expect(editor.active).toBeNull()
    heading.remove()
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    expect(editor.active).toBeNull()
  })

  it('forgets the request if it couldn’t be sent', () => {
    const { editor, heading } = setup({ sent: false })
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    expect(editor.active).toBeNull()
  })

  it('does not start if the element changed shape before the answer came', () => {
    const { editor, heading } = setup()
    editor.request(heading, point)
    heading.innerHTML = 'Hello <em>world</em>'
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    expect(editor.active).toBeNull()
    expect(heading.hasAttribute('contenteditable')).toBe(false)
  })

  it('warns the developer about a refused marker they can fix, and stays read-only', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { editor, heading } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { ok: false, reason: 'mismatch' })
    expect(warn).toHaveBeenCalledOnce()
    expect(String(warn.mock.calls[0]?.[0])).toContain('"layout.0.heading"')
    expect(heading.hasAttribute('contenteditable')).toBe(false)
  })

  it('does not warn about an empty value', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { editor, heading } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { ok: false, reason: 'empty' })
    expect(warn).not.toHaveBeenCalled()
  })

  it('does not warn in production', () => {
    vi.stubEnv('NODE_ENV', 'production')
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { editor, heading } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { ok: false, reason: 'mismatch' })
    expect(warn).not.toHaveBeenCalled()
    vi.unstubAllEnvs()
  })

  it.each(['Enter', 'Escape'])('stops editing a single-line field on %s', (name) => {
    const { editor, heading, onPatch, onStop } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    expect(key(heading, name).defaultPrevented).toBe(true)
    expect(editor.active).toBeNull()
    expect(onStop).toHaveBeenCalledOnce()
    expect(onPatch).not.toHaveBeenCalled()
    expect(heading.hasAttribute('contenteditable')).toBe(false)
    expect(heading.hasAttribute('data-onpage-editing')).toBe(false)
  })

  it('inserts a line break on Enter in a textarea', () => {
    const { body, editor, onPatch } = setup()
    editor.request(body, point)
    editor.answer('layout.0.body', { multiline: true, ok: true })
    const range = document.createRange()
    range.setStart(body.firstChild!, 4)
    range.collapse(true)
    document.getSelection()!.removeAllRanges()
    document.getSelection()!.addRange(range)
    key(body, 'Enter')
    expect(onPatch).toHaveBeenLastCalledWith('layout.0.body', 'Line\n one')
    expect(editor.active?.path).toBe('layout.0.body')
  })

  it('can put the caret after a line break at the end, and drops the helper on stop', () => {
    const { body, editor, onPatch } = setup()
    editor.request(body, point)
    editor.answer('layout.0.body', { multiline: true, ok: true })
    caretAt(body, 8)
    key(body, 'Enter')
    expect(onPatch).toHaveBeenLastCalledWith('layout.0.body', 'Line one\n')
    // An extra, phantom line break lets the empty last line render and take the caret.
    expect(body.textContent).toBe('Line one\n\n')
    expect(document.getSelection()!.focusOffset).toBe(9)

    // Typing on the new line replaces the phantom.
    body.firstChild!.nodeValue = 'Line one\nTwo\n'
    body.dispatchEvent(new Event('input'))
    expect(onPatch).toHaveBeenLastCalledWith('layout.0.body', 'Line one\nTwo')
    expect(body.textContent).toBe('Line one\nTwo')

    caretAt(body, 12)
    key(body, 'Enter')
    body.blur()
    expect(onPatch).toHaveBeenLastCalledWith('layout.0.body', 'Line one\nTwo\n')
    expect(body.textContent).toBe('Line one\nTwo\n')
  })

  it('keeps its keys from the page, so Escape doesn’t also clear the Selection', () => {
    const { editor, heading } = setup()
    const onDocKey = vi.fn()
    document.addEventListener('keydown', onDocKey)
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    key(heading, 'a')
    key(heading, 'Escape')
    expect(onDocKey).not.toHaveBeenCalled()
    document.removeEventListener('keydown', onDocKey)
  })

  it('stops when the field loses focus', () => {
    const { editor, heading, onStop } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    heading.blur()
    expect(editor.active).toBeNull()
    expect(onStop).toHaveBeenCalledOnce()
  })

  it('moves on to another marker clicked while editing', () => {
    const { body, editor, heading, onStop } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    editor.request(body, point)
    expect(onStop).toHaveBeenCalledOnce()
    editor.answer('layout.0.body', { multiline: true, ok: true })
    expect(editor.active?.element).toBe(body)
  })

  it('blocks formatting and dropped content', () => {
    const { editor, heading } = setup()
    editor.request(heading, point)
    editor.answer('layout.0.heading', { multiline: false, ok: true })
    for (const inputType of ['formatBold', 'insertParagraph', 'insertFromDrop']) {
      const event = new InputEvent('beforeinput', { cancelable: true, inputType })
      heading.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }
    const typing = new InputEvent('beforeinput', { cancelable: true, inputType: 'insertText' })
    heading.dispatchEvent(typing)
    expect(typing.defaultPrevented).toBe(false)
  })
})
