import { describe, expect, it } from 'vitest'

import { ADMIN_TO_BRIDGE, BRIDGE_TO_ADMIN, createMessage, parseMessage, PROTOCOL } from './messages'

const envelope = { protocol: PROTOCOL, version: 1 }

describe('parseMessage', () => {
  it('accepts valid messages of the accepted types', () => {
    const hello = createMessage('hello', { capabilities: ['refresh'] })
    expect(parseMessage(hello, BRIDGE_TO_ADMIN)).toEqual({ message: hello, ok: true })
    const refresh = createMessage('refresh', {})
    expect(parseMessage(refresh, ADMIN_TO_BRIDGE)).toEqual({ message: refresh, ok: true })
  })

  it.each([null, undefined, 'hello', 42, [], { type: 'hello' }, { protocol: 'other', type: 'x' }])(
    'treats %j as foreign',
    (data) => {
      expect(parseMessage(data, BRIDGE_TO_ADMIN)).toEqual({ ok: false, reason: 'foreign' })
    },
  )

  it('ignores types this side does not handle, including newer ones', () => {
    expect(parseMessage({ ...envelope, type: 'teleport' }, ADMIN_TO_BRIDGE)).toEqual({
      ok: false,
      reason: 'unknown-type',
    })
    // A message meant for the other side is unknown here too.
    expect(parseMessage(createMessage('refresh', {}), BRIDGE_TO_ADMIN)).toEqual({
      ok: false,
      reason: 'unknown-type',
    })
  })

  it('accepts a newer protocol version for a type it knows', () => {
    const fromNewerPeer = {
      ...envelope,
      capabilities: ['refresh', 'fly'],
      type: 'hello',
      version: 7,
    }
    expect(parseMessage(fromNewerPeer, BRIDGE_TO_ADMIN).ok).toBe(true)
  })

  it.each([
    ['missing version', { protocol: PROTOCOL, type: 'hello', capabilities: [] }],
    ['fractional version', { ...envelope, version: 1.5, type: 'hello', capabilities: [] }],
    ['zero version', { ...envelope, version: 0, type: 'hello', capabilities: [] }],
    ['non-string type', { ...envelope, type: 3 }],
    ['missing capabilities', { ...envelope, type: 'hello' }],
    ['capabilities not an array', { ...envelope, type: 'hello', capabilities: 'refresh' }],
    ['non-string capability', { ...envelope, type: 'hello', capabilities: ['refresh', 1] }],
    ['empty capability', { ...envelope, type: 'hello', capabilities: [''] }],
    ['too many capabilities', { ...envelope, type: 'hello', capabilities: Array(65).fill('x') }],
  ])('rejects a malformed message: %s', (_, data) => {
    expect(parseMessage(data, BRIDGE_TO_ADMIN)).toEqual({ ok: false, reason: 'malformed' })
  })
})

describe('select', () => {
  const accept = ['select'] as const

  it.each([
    ['a top-level Block', { path: 'layout.0' }],
    ['a nested Block, revealed', { path: 'layout.1.columns.0.blocks.2', reveal: true }],
    ['clearing the Selection', { path: null }],
  ])('accepts %s', (_, payload) => {
    expect(parseMessage(createMessage('select', payload), accept).ok).toBe(true)
  })

  it.each([
    ['a missing path', {}],
    ['an empty path', { path: '' }],
    ['a selector smuggled in as a path', { path: 'layout"] , *' }],
    ['a numeric path', { path: 3 }],
    ['a non-boolean reveal', { path: 'layout.0', reveal: 'yes' }],
  ])('rejects %s as malformed', (_, payload) => {
    expect(parseMessage(createMessage('select', payload as never), accept)).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it('travels both ways', () => {
    expect(BRIDGE_TO_ADMIN).toContain('select')
    expect(ADMIN_TO_BRIDGE).toContain('select')
  })
})

describe('insert and placeholder', () => {
  it('accepts an insert request into a nested Drop Zone', () => {
    const message = createMessage('insert', { index: 0, path: 'layout.1.columns.0.blocks' })
    expect(parseMessage(message, ['insert']).ok).toBe(true)
  })

  it('accepts a placeholder with a label', () => {
    const message = createMessage('placeholder', { index: 3, label: 'Content', path: 'layout' })
    expect(parseMessage(message, ['placeholder']).ok).toBe(true)
  })

  it.each([
    ['a negative index', { index: -1, path: 'layout' }],
    ['a fractional index', { index: 1.5, path: 'layout' }],
    ['an absurd index', { index: 1e9, path: 'layout' }],
    ['a string index', { index: '2', path: 'layout' }],
    ['a missing path', { index: 0 }],
    ['a selector as the path', { index: 0, path: 'layout"]' }],
  ])('rejects an insert with %s', (_, payload) => {
    expect(parseMessage(createMessage('insert', payload as never), ['insert'])).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it.each([
    ['a missing label', { index: 0, path: 'layout' }],
    ['a huge label', { index: 0, label: 'x'.repeat(201), path: 'layout' }],
  ])('rejects a placeholder with %s', (_, payload) => {
    expect(parseMessage(createMessage('placeholder', payload as never), ['placeholder']).ok).toBe(
      false,
    )
  })

  it('flows Bridge → admin for insert and admin → Bridge for placeholder', () => {
    expect(BRIDGE_TO_ADMIN).toContain('insert')
    expect(ADMIN_TO_BRIDGE).toContain('placeholder')
    expect(
      parseMessage(createMessage('insert', { index: 0, path: 'layout' }), ADMIN_TO_BRIDGE),
    ).toEqual({ ok: false, reason: 'unknown-type' })
  })
})

describe('operation', () => {
  it.each(['move-up', 'move-down', 'duplicate', 'delete'])('accepts %s on a nested Block', (op) => {
    const message = createMessage('operation', { op, path: 'layout.1.columns.0.blocks.1' } as never)
    expect(parseMessage(message, ['operation']).ok).toBe(true)
  })

  it.each([
    ['an unknown operation', { op: 'explode', path: 'layout.0' }],
    ['a missing operation', { path: 'layout.0' }],
    ['a missing path', { op: 'delete' }],
    ['a selector as the path', { op: 'delete', path: 'layout.0"]' }],
  ])('rejects %s', (_, payload) => {
    expect(parseMessage(createMessage('operation', payload as never), ['operation'])).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it('only flows Bridge → admin', () => {
    expect(BRIDGE_TO_ADMIN).toContain('operation')
    const message = createMessage('operation', { op: 'delete', path: 'layout.0' })
    expect(parseMessage(message, ADMIN_TO_BRIDGE)).toEqual({ ok: false, reason: 'unknown-type' })
  })
})

describe('inline editing', () => {
  const path = 'layout.1.columns.0.blocks.2.heading'

  it('accepts edit, editable and patch messages', () => {
    for (const text of ['Hello', '', null]) {
      expect(parseMessage(createMessage('edit', { path, text }), BRIDGE_TO_ADMIN).ok).toBe(true)
    }
    expect(
      parseMessage(createMessage('patch', { path, value: 'Hi\nthere' }), BRIDGE_TO_ADMIN).ok,
    ).toBe(true)
    expect(
      parseMessage(createMessage('editable', { multiline: true, ok: true, path }), ADMIN_TO_BRIDGE)
        .ok,
    ).toBe(true)
    expect(
      parseMessage(
        createMessage('editable', { ok: false, path, reason: 'mismatch' }),
        ADMIN_TO_BRIDGE,
      ).ok,
    ).toBe(true)
  })

  it.each([
    ['an edit without a path', 'edit', { text: 'Hi' }],
    ['an edit with a number as text', 'edit', { path, text: 3 }],
    ['a patch with a selector as the path', 'patch', { path: 'a"]', value: 'Hi' }],
    ['a patch without a value', 'patch', { path }],
    ['a patch with a huge value', 'patch', { path, value: 'x'.repeat(100_001) }],
    ['an approval without multiline', 'editable', { ok: true, path }],
    ['a refusal with an unknown reason', 'editable', { ok: false, path, reason: 'nope' }],
    ['an answer without ok', 'editable', { path }],
  ] as const)('rejects %s', (_, type, payload) => {
    const direction = type === 'editable' ? ADMIN_TO_BRIDGE : BRIDGE_TO_ADMIN
    expect(parseMessage(createMessage(type, payload as never), direction)).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it('flows edit and patch Bridge → admin, editable admin → Bridge', () => {
    expect(parseMessage(createMessage('patch', { path, value: 'Hi' }), ADMIN_TO_BRIDGE)).toEqual({
      ok: false,
      reason: 'unknown-type',
    })
    expect(
      parseMessage(
        createMessage('editable', { multiline: false, ok: true, path }),
        BRIDGE_TO_ADMIN,
      ),
    ).toEqual({ ok: false, reason: 'unknown-type' })
  })
})

describe('errors', () => {
  it('accepts a list of Paths, including an empty one', () => {
    for (const paths of [[], ['title', 'layout.1.columns.0.blocks.2.heading']]) {
      expect(parseMessage(createMessage('errors', { paths }), ADMIN_TO_BRIDGE).ok).toBe(true)
    }
  })

  it.each([
    ['no list', {}],
    ['a list of non-Paths', { paths: ['a"]'] }],
    ['a list that is not an array', { paths: 'title' }],
    ['a list longer than the cap', { paths: Array.from({ length: 501 }, (_, i) => `f${i}`) }],
  ] as const)('rejects %s', (_, payload) => {
    expect(parseMessage(createMessage('errors', payload as never), ADMIN_TO_BRIDGE)).toEqual({
      ok: false,
      reason: 'malformed',
    })
  })

  it('flows admin → Bridge only', () => {
    expect(parseMessage(createMessage('errors', { paths: [] }), BRIDGE_TO_ADMIN)).toEqual({
      ok: false,
      reason: 'unknown-type',
    })
  })
})
