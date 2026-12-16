// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'

import { checkInlineField, refusalWarning } from './inline'
import { closestField, FIELD_ATTR, markerText } from './markers'
import { field } from './react/field'

const element = (html: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  return host.firstElementChild!
}

describe('field()', () => {
  it('marks an element with the field’s Path, joining segments', () => {
    expect(field('layout.1.columns.0.blocks.2', 'heading')).toEqual({
      [FIELD_ATTR]: 'layout.1.columns.0.blocks.2.heading',
    })
    expect(field('title')).toEqual({ [FIELD_ATTR]: 'title' })
  })

  it('adds no marker when the Path isn’t known', () => {
    expect(field(undefined, 'heading')).toEqual({})
    expect(field('layout.0', null)).toEqual({})
  })
})

describe('Field Markers in the DOM', () => {
  it('finds the marker around a click target', () => {
    const marked = element(`<h2 ${FIELD_ATTR}="layout.0.heading"><em>Hi</em></h2>`)
    expect(closestField(marked.querySelector('em'))).toBe(marked)
    expect(closestField(marked.querySelector('em')!.firstChild)).toBe(marked)
    expect(closestField(element('<p>plain</p>'))).toBeNull()
  })

  it.each([
    ['a single text node', '<h2>Hello world</h2>', 'Hello world'],
    ['text with inner spaces kept verbatim', '<h2>  two  spaces </h2>', '  two  spaces '],
    ['an empty element', '<h2></h2>', null],
    ['a child element', '<h2>Hello <em>world</em></h2>', null],
    ['only a child element', '<h2><span>Hello</span></h2>', null],
  ])('reads %s', (_, html, expected) => {
    expect(markerText(element(html))).toBe(expected)
  })

  it('treats several adjacent text nodes as structure it can’t edit', () => {
    const h2 = element('<h2></h2>')
    h2.append('Hello', ' world')
    expect(markerText(h2)).toBeNull()
  })
})

describe('checkInlineField', () => {
  const text = (value: unknown) => ({ type: 'text', value })

  it('accepts text and textarea fields showing their value verbatim', () => {
    expect(checkInlineField('Hello', text('Hello'))).toEqual({ multiline: false, ok: true })
    expect(checkInlineField('A\nB', { type: 'textarea', value: 'A\nB' })).toEqual({
      multiline: true,
      ok: true,
    })
  })

  it.each([
    ['no field at the Path', 'Hello', null, 'missing'],
    ['a rich text field', 'Hello', { type: 'richText', value: {} }, 'unsupported'],
    ['a number field', '3', { type: 'number', value: 3 }, 'unsupported'],
    ['an empty value', null, text(''), 'empty'],
    ['a missing value', null, text(undefined), 'empty'],
    ['an element with child elements', null, text('Hello'), 'structure'],
    ['truncated text', 'Hello wo…', text('Hello world'), 'mismatch'],
    ['formatted text', 'HELLO', text('Hello'), 'mismatch'],
    ['trimmed text', 'Hello', text('Hello '), 'mismatch'],
  ] as const)('refuses %s', (_, shown, fieldState, reason) => {
    expect(checkInlineField(shown, fieldState)).toEqual({ ok: false, reason })
  })

  it('warns the developer about fixable markup, but not about empty values', () => {
    expect(refusalWarning('layout.0.heading', 'mismatch')).toContain('"layout.0.heading"')
    expect(refusalWarning('layout.0.heading', 'missing')).toContain('field()')
    expect(refusalWarning('layout.0.heading', 'empty')).toBeNull()
  })
})
