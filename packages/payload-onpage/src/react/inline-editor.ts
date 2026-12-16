import { type InlineCheck, refusalWarning } from '../inline'
import { FIELD_ATTR, markerText } from '../markers'
import { isPath } from '../path'

export type InlineEditor = {
  /** The Inline Field being typed into, if any. */
  readonly active: { element: HTMLElement; path: string } | null
  /** The admin's answer to `onRequest`: start editing, or explain why not. */
  answer(path: string, check: InlineCheck): void
  destroy(): void
  /** The editor clicked a Field Marker at `point`; asks the admin whether it can be edited. */
  request(element: HTMLElement, point: { x: number; y: number }): void
  /** Stops editing (as if the field lost focus). */
  stop(): void
}

type Active = {
  element: HTMLElement
  multiline: boolean
  path: string
  /**
   * The text ends in an extra line break that isn't part of the value. Browsers don't render a
   * trailing line break as an empty line, so without it the caret can't sit after one.
   */
  phantom: boolean
  /** The text node React rendered. Kept in place so React can still update it after a refresh. */
  textNode: Text
  value: string
}

/**
 * Typing into Inline Fields on the Canvas (ADR-0003). The marked element becomes editable once
 * the admin confirms it shows the field's value verbatim; every keystroke is patched straight
 * into the DOM by the browser and sent to the admin as the field's new value. Only plain text
 * goes in: no formatting, and line breaks only in textareas.
 */
export function createInlineEditor({
  doc,
  onPatch,
  onRequest,
  onStop,
}: {
  doc: Document
  /** The field's value changed. */
  onPatch: (path: string, value: string) => void
  /** Asks the admin about the marker for `path` showing `text`. False if it couldn't be sent. */
  onRequest: (path: string, text: null | string) => boolean
  /** Editing ended (blur, Escape, Enter in a single-line field, or `stop()`). */
  onStop: () => void
}): InlineEditor {
  let pending: { element: HTMLElement; path: string; point: { x: number; y: number } } | null = null
  let active: Active | null = null

  const selection = () => doc.getSelection()

  /** The caret's position as a character offset into the element's text. */
  const caretOffset = (element: HTMLElement) => {
    const sel = selection()
    if (!sel || sel.rangeCount === 0 || !element.contains(sel.focusNode)) {
      return element.textContent?.length ?? 0
    }
    const range = doc.createRange()
    range.selectNodeContents(element)
    range.setEnd(sel.focusNode!, sel.focusOffset)
    return range.toString().length
  }

  const placeCaret = (node: Text, offset: number) => {
    const sel = selection()
    if (!sel) {
      return
    }
    const range = doc.createRange()
    range.setStart(node, Math.min(offset, node.length))
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
  }

  /** Puts the caret where the editor clicked, if the browser can tell us. */
  const caretFromPoint = (node: Text, point: { x: number; y: number }) => {
    const d = doc as Document & {
      caretPositionFromPoint?: (x: number, y: number) => { offset: number; offsetNode: Node } | null
      caretRangeFromPoint?: (x: number, y: number) => Range | null
    }
    const position = d.caretPositionFromPoint?.(point.x, point.y)
    if (position?.offsetNode === node) {
      return position.offset
    }
    const range = d.caretRangeFromPoint?.(point.x, point.y)
    return range?.startContainer === node ? range.startOffset : node.length
  }

  /** What the element shows for `value` while editing: a trailing line break gets a phantom. */
  const shownText = (state: Active, value: string) =>
    state.multiline && value.endsWith('\n') ? `${value}\n` : value

  /**
   * Reads the value after an edit and tidies the element. Editing can split, merge or remove text
   * nodes; the text goes back into React's own node, so the element keeps exactly the node React
   * will update on the next refresh.
   */
  const normalize = (state: Active) => {
    const { element, textNode } = state
    const text = element.textContent ?? ''
    const value = state.phantom && text.endsWith('\n') ? text.slice(0, -1) : text
    const shown = shownText(state, value)
    if (
      element.childNodes.length !== 1 ||
      element.firstChild !== textNode ||
      textNode.nodeValue !== shown
    ) {
      const caret = Math.min(caretOffset(element), value.length)
      textNode.nodeValue = shown
      element.replaceChildren(textNode)
      placeCaret(textNode, caret)
    }
    state.phantom = shown !== value
    return value
  }

  const changed = () => {
    if (!active) {
      return
    }
    const value = normalize(active)
    if (value !== active.value) {
      active.value = value
      onPatch(active.path, value)
    }
  }

  /** Inserts a line break as text, which is how a textarea's value holds it. */
  const insertNewline = (state: Active) => {
    const caret = caretOffset(state.element)
    const text = state.value
    const sel = selection()
    const end = sel && !sel.isCollapsed ? caret + sel.toString().length : caret
    const [from, to] = [Math.min(caret, end), Math.min(Math.max(caret, end), text.length)]
    const value = `${text.slice(0, from)}\n${text.slice(to)}`
    state.textNode.nodeValue = shownText(state, value)
    state.phantom = state.textNode.nodeValue !== value
    placeCaret(state.textNode, from + 1)
    changed()
  }

  const onBeforeInput = (event: InputEvent) => {
    // Plain text only: no bold/italic shortcuts, no paragraphs, no dropped markup.
    if (
      event.inputType.startsWith('format') ||
      event.inputType === 'insertParagraph' ||
      event.inputType === 'insertLineBreak' ||
      event.inputType === 'insertFromDrop'
    ) {
      event.preventDefault()
    }
  }

  const onKeyDown = (event: KeyboardEvent) => {
    if (!active) {
      return
    }
    // Keep the editor's keys to the field: Escape here doesn't clear the Selection.
    event.stopPropagation()
    if (event.key === 'Escape') {
      event.preventDefault()
      active.element.blur()
    } else if (event.key === 'Enter') {
      event.preventDefault()
      if (active.multiline) {
        insertNewline(active)
      } else {
        active.element.blur()
      }
    }
  }

  const onPaste = (event: ClipboardEvent) => {
    if (!active) {
      return
    }
    event.preventDefault()
    let text = event.clipboardData?.getData('text/plain') ?? ''
    if (!active.multiline) {
      text = text.replace(/\s*[\r\n]+\s*/g, ' ')
    }
    doc.execCommand('insertText', false, text)
  }

  const onBlur = () => stop()

  const start = (
    element: HTMLElement,
    path: string,
    multiline: boolean,
    point: { x: number; y: number },
  ) => {
    // The page may have re-rendered since the click; it must still be one text node.
    const textNode = element.firstChild as null | Text
    if (markerText(element) === null || !textNode) {
      return
    }
    element.setAttribute('contenteditable', 'plaintext-only')
    if (element.contentEditable !== 'plaintext-only') {
      element.setAttribute('contenteditable', 'true')
    }
    element.setAttribute('data-onpage-editing', '')
    element.addEventListener('beforeinput', onBeforeInput)
    element.addEventListener('input', changed)
    element.addEventListener('keydown', onKeyDown)
    element.addEventListener('paste', onPaste)
    element.addEventListener('blur', onBlur)
    const value = textNode.nodeValue ?? ''
    active = { element, multiline, path, phantom: false, textNode, value }
    textNode.nodeValue = shownText(active, value)
    active.phantom = textNode.nodeValue !== value
    element.focus({ preventScroll: true })
    placeCaret(textNode, caretFromPoint(textNode, point))
  }

  const stop = () => {
    if (!active) {
      return
    }
    const { element, phantom, textNode, value } = active
    active = null
    if (phantom && element.firstChild === textNode) {
      textNode.nodeValue = value
    }
    element.removeEventListener('beforeinput', onBeforeInput)
    element.removeEventListener('input', changed)
    element.removeEventListener('keydown', onKeyDown)
    element.removeEventListener('paste', onPaste)
    element.removeEventListener('blur', onBlur)
    element.removeAttribute('contenteditable')
    element.removeAttribute('data-onpage-editing')
    onStop()
  }

  return {
    get active() {
      return active ? { element: active.element, path: active.path } : null
    },
    answer: (path, check) => {
      if (pending?.path !== path) {
        return
      }
      const { element, point } = pending
      pending = null
      if (!element.isConnected) {
        return
      }
      if (check.ok) {
        start(element, path, check.multiline, point)
        return
      }
      // The admin has focused the field in the Form Column instead.
      const warning = refusalWarning(path, check.reason)
      if (warning && process.env.NODE_ENV !== 'production') {
        console.warn(warning, element)
      }
    },
    destroy: () => {
      pending = null
      stop()
    },
    request: (element, point) => {
      const path = element.getAttribute(FIELD_ATTR)
      if (!isPath(path) || active?.element === element) {
        return
      }
      stop()
      pending = { element, path, point }
      if (!onRequest(path, markerText(element))) {
        pending = null
      }
    },
    stop,
  }
}
