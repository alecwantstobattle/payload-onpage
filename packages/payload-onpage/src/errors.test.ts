import { describe, expect, it } from 'vitest'

import { errorPaths, errorsByBlock, MAX_ERRORS } from './errors'

describe('errorPaths', () => {
  const fields = {
    'layout.0.heading': { valid: false },
    'layout.0.body': { valid: true },
    'layout.1.columns.0.blocks.0.title': { valid: false },
    'layout.2.hidden': { passesCondition: false, valid: false },
    title: { valid: false },
    slug: {},
  }

  it('lists the fields that failed validation, sorted', () => {
    expect(errorPaths(fields, true)).toEqual([
      'layout.0.heading',
      'layout.1.columns.0.blocks.0.title',
      'title',
    ])
  })

  it('shows nothing until the form is submitted, like Payload', () => {
    expect(errorPaths(fields, false)).toEqual([])
  })

  it('skips fields hidden by their condition and malformed Paths', () => {
    const paths = errorPaths({ 'bad path': { valid: false }, ...fields }, true)
    expect(paths).not.toContain('layout.2.hidden')
    expect(paths).not.toContain('bad path')
  })

  it('caps the list', () => {
    const many = Object.fromEntries(
      Array.from({ length: MAX_ERRORS + 10 }, (_, i) => [`f${i}`, { valid: false }]),
    )
    expect(errorPaths(many, true)).toHaveLength(MAX_ERRORS)
  })
})

describe('errorsByBlock', () => {
  const onPage =
    (...paths: string[]) =>
    (path: string) =>
      paths.includes(path)

  it('counts each error on the Block that holds it', () => {
    const counts = errorsByBlock(
      ['layout.0.heading', 'layout.0.body', 'layout.2.title'],
      onPage('layout.0', 'layout.1', 'layout.2'),
    )
    expect([...counts]).toEqual([
      ['layout.0', 2],
      ['layout.2', 1],
    ])
  })

  it('puts an error inside a nested Block on the nested Block', () => {
    const counts = errorsByBlock(
      ['layout.1.columns.0.blocks.2.heading'],
      onPage('layout.1', 'layout.1.columns.0.blocks.2'),
    )
    expect([...counts]).toEqual([['layout.1.columns.0.blocks.2', 1]])
  })

  it('falls back to the nearest parent on the page, skipping array rows', () => {
    // `layout.1.columns.0` is an array row, not a Block; the nested Block isn't rendered.
    const counts = errorsByBlock(['layout.1.columns.0.blocks.2.heading'], onPage('layout.1'))
    expect([...counts]).toEqual([['layout.1', 1]])
  })

  it('leaves errors outside every Block unassigned', () => {
    expect(errorsByBlock(['title', 'layout.5.heading'], onPage('layout.0')).size).toBe(0)
  })
})
