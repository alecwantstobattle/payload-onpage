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
