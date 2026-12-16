import { describe, expect, it, vi } from 'vitest'

import { createMessage, PROTOCOL } from './messages'
import { createAdminSession, createBridgeSession } from './sessions'
import { deliver, linkedWindows } from './test-utils'

function connect(options: { adminCaps?: string[]; bridgeCaps?: string[] } = {}) {
  const { admin, canvas } = linkedWindows()
  const onRefresh = vi.fn()
  const onAdminReject = vi.fn()
  const onBridgeReject = vi.fn()
  const adminSession = createAdminSession({
    capabilities: options.adminCaps,
    onReject: onAdminReject,
    peer: () => canvas,
    peerOrigin: canvas.origin,
    self: admin,
  })
  const bridgeSession = createBridgeSession({
    capabilities: options.bridgeCaps,
    onRefresh,
    onReject: onBridgeReject,
    peer: () => canvas.parent,
    peerOrigin: admin.origin,
    self: canvas,
  })
  return { admin, adminSession, bridgeSession, canvas, onAdminReject, onBridgeReject, onRefresh }
}

describe('handshake', () => {
  it('completes, and each side learns the other one’s capabilities', () => {
    const { adminSession, bridgeSession } = connect({
      adminCaps: ['refresh', 'select'],
      bridgeCaps: ['refresh', 'overlay'],
    })
    expect(adminSession.bridgeCapabilities).toEqual(['refresh', 'overlay'])
    expect(bridgeSession.adminCapabilities).toEqual(['refresh', 'select'])
  })

  it('sends refresh only to a connected Bridge that can refresh', () => {
    const { adminSession, onRefresh: refreshed } = connect()
    expect(adminSession.refresh()).toBe(true)
    expect(refreshed).toHaveBeenCalledOnce()

    adminSession.reset()
    expect(adminSession.refresh()).toBe(false)

    const { adminSession: noRefresh } = connect({ bridgeCaps: ['overlay'] })
    expect(noRefresh.refresh()).toBe(false)
  })
})

describe('unknown and malformed messages', () => {
  it('ignores a message type it does not know, without error', () => {
    const { admin, adminSession, canvas, onAdminReject, onBridgeReject, onRefresh } = connect()
    const fromTheFuture = { protocol: PROTOCOL, type: 'teleport', version: 2, to: 'mars' }

    expect(() => deliver(canvas, fromTheFuture, admin.origin, admin)).not.toThrow()
    expect(() => deliver(admin, fromTheFuture, canvas.origin, canvas)).not.toThrow()
    expect(onBridgeReject).toHaveBeenCalledWith('unknown-type', fromTheFuture)
    expect(onAdminReject).toHaveBeenCalledWith('unknown-type', fromTheFuture)
    expect(onRefresh).not.toHaveBeenCalled()
    // The connection still works afterwards.
    expect(adminSession.refresh()).toBe(true)
    expect(onRefresh).toHaveBeenCalledOnce()
  })

  it('rejects malformed messages and does not act on them', () => {
    const { admin, adminSession, canvas, onAdminReject, onBridgeReject, onRefresh } = connect()
    adminSession.reset()

    const badHello = { protocol: PROTOCOL, type: 'hello', version: 1, capabilities: 'refresh' }
    deliver(admin, badHello, canvas.origin, canvas)
    expect(onAdminReject).toHaveBeenCalledWith('malformed', badHello)
    expect(adminSession.bridgeCapabilities).toBeNull()

    const badRefresh = { protocol: PROTOCOL, type: 'refresh', version: 'one' }
    deliver(canvas, badRefresh, admin.origin, admin)
    expect(onBridgeReject).toHaveBeenCalledWith('malformed', badRefresh)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('ignores other scripts’ messages silently', () => {
    const { admin, canvas, onBridgeReject } = connect()
    deliver(canvas, { type: 'payload-document-event' }, admin.origin, admin)
    deliver(canvas, 'webpackHotUpdate', admin.origin, admin)
    expect(onBridgeReject).not.toHaveBeenCalled()
  })
})

describe('origin and source checks', () => {
  it('ignores messages from any other origin', () => {
    const { admin, canvas, onRefresh } = connect()
    deliver(canvas, createMessage('refresh', {}), 'https://evil.test', admin)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('ignores a hello from another origin', () => {
    const { admin, adminSession, canvas } = connect()
    adminSession.reset()
    deliver(
      admin,
      createMessage('hello', { capabilities: ['refresh'] }),
      'https://evil.test',
      canvas,
    )
    expect(adminSession.bridgeCapabilities).toBeNull()
  })

  it('ignores messages from another window, even with the right origin', () => {
    const { admin, canvas, onRefresh } = connect()
    const otherWindow = {}
    deliver(canvas, createMessage('refresh', {}), admin.origin, otherWindow)
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('sends only to the peer origin, never "*"', () => {
    const { admin, canvas } = connect()
    expect(canvas.sent.every((s) => s.targetOrigin === canvas.origin)).toBe(true)
    expect(admin.sent.every((s) => s.targetOrigin === admin.origin)).toBe(true)
    expect(canvas.sent.length + admin.sent.length).toBeGreaterThan(0)
  })

  it('stops listening once closed', () => {
    const { admin, bridgeSession, canvas, onRefresh } = connect()
    bridgeSession.close()
    deliver(canvas, createMessage('refresh', {}), admin.origin, admin)
    expect(onRefresh).not.toHaveBeenCalled()
  })
})

describe('selection', () => {
  function connectSelecting(options: { adminCaps?: string[]; bridgeCaps?: string[] } = {}) {
    const { admin, canvas } = linkedWindows()
    const onAdminSelect = vi.fn()
    const onBridgeSelect = vi.fn()
    const adminSession = createAdminSession({
      capabilities: options.adminCaps,
      onSelect: onAdminSelect,
      peer: () => canvas,
      peerOrigin: canvas.origin,
      self: admin,
    })
    const bridgeSession = createBridgeSession({
      capabilities: options.bridgeCaps,
      onRefresh: vi.fn(),
      onSelect: onBridgeSelect,
      peer: () => canvas.parent,
      peerOrigin: admin.origin,
      self: canvas,
    })
    return { adminSession, bridgeSession, onAdminSelect, onBridgeSelect }
  }

  it('carries a Selection made on the Canvas to the admin', () => {
    const { bridgeSession, onAdminSelect } = connectSelecting()
    expect(bridgeSession.select('layout.1.columns.0.blocks.2')).toBe(true)
    expect(onAdminSelect).toHaveBeenCalledWith('layout.1.columns.0.blocks.2')
  })

  it('carries a Selection made in the Form Column to the Canvas, with reveal', () => {
    const { adminSession, onBridgeSelect } = connectSelecting()
    expect(adminSession.select('layout.3', { reveal: true })).toBe(true)
    expect(onBridgeSelect).toHaveBeenCalledWith('layout.3', true)
    adminSession.select(null)
    expect(onBridgeSelect).toHaveBeenLastCalledWith(null, false)
  })

  it('is not sent to a peer that did not advertise select (an older Bridge or admin)', () => {
    const oldBridge = connectSelecting({ bridgeCaps: ['refresh'] })
    expect(oldBridge.adminSession.select('layout.0')).toBe(false)
    expect(oldBridge.onBridgeSelect).not.toHaveBeenCalled()

    const oldAdmin = connectSelecting({ adminCaps: ['refresh'] })
    expect(oldAdmin.bridgeSession.select('layout.0')).toBe(false)
    expect(oldAdmin.onAdminSelect).not.toHaveBeenCalled()
  })
})

describe('inserting', () => {
  function connectInserting(options: { adminCaps?: string[]; bridgeCaps?: string[] } = {}) {
    const { admin, canvas } = linkedWindows()
    const onInsert = vi.fn()
    const onPlaceholder = vi.fn()
    const adminSession = createAdminSession({
      capabilities: options.adminCaps,
      onInsert,
      peer: () => canvas,
      peerOrigin: canvas.origin,
      self: admin,
    })
    const bridgeSession = createBridgeSession({
      capabilities: options.bridgeCaps,
      onPlaceholder,
      onRefresh: vi.fn(),
      peer: () => canvas.parent,
      peerOrigin: admin.origin,
      self: canvas,
    })
    return { adminSession, bridgeSession, onInsert, onPlaceholder }
  }

  it('carries an insert request to the admin and a placeholder back', () => {
    const { adminSession, bridgeSession, onInsert, onPlaceholder } = connectInserting()
    expect(bridgeSession.insert('layout.1.columns.0.blocks', 0)).toBe(true)
    expect(onInsert).toHaveBeenCalledWith('layout.1.columns.0.blocks', 0)
    expect(adminSession.placeholder('layout', 2, 'Content')).toBe(true)
    expect(onPlaceholder).toHaveBeenCalledWith('layout', 2, 'Content')
  })

  it('is not used with a peer that did not advertise insert', () => {
    const oldAdmin = connectInserting({ adminCaps: ['refresh', 'select'] })
    expect(oldAdmin.bridgeSession.insert('layout', 0)).toBe(false)
    expect(oldAdmin.onInsert).not.toHaveBeenCalled()

    const oldBridge = connectInserting({ bridgeCaps: ['refresh', 'select'] })
    expect(oldBridge.adminSession.placeholder('layout', 0, 'Content')).toBe(false)
    expect(oldBridge.onPlaceholder).not.toHaveBeenCalled()
  })
})

describe('operations', () => {
  function connectOperating(options: { adminCaps?: string[]; bridgeCaps?: string[] } = {}) {
    const { admin, canvas } = linkedWindows()
    const onOperation = vi.fn()
    const onPlaceholder = vi.fn()
    const adminSession = createAdminSession({
      capabilities: options.adminCaps,
      onOperation,
      peer: () => canvas,
      peerOrigin: canvas.origin,
      self: admin,
    })
    const bridgeSession = createBridgeSession({
      capabilities: options.bridgeCaps,
      onPlaceholder,
      onRefresh: vi.fn(),
      peer: () => canvas.parent,
      peerOrigin: admin.origin,
      self: canvas,
    })
    return { adminSession, bridgeSession, onOperation, onPlaceholder }
  }

  it('carries an operation to the admin', () => {
    const { bridgeSession, onOperation } = connectOperating()
    expect(bridgeSession.operate('move-up', 'layout.1.columns.0.blocks.1')).toBe(true)
    expect(onOperation).toHaveBeenCalledWith('move-up', 'layout.1.columns.0.blocks.1')
  })

  it('is not used with an admin that did not advertise operation', () => {
    const { bridgeSession, onOperation } = connectOperating({
      adminCaps: ['insert', 'refresh', 'select'],
    })
    expect(bridgeSession.operate('delete', 'layout.0')).toBe(false)
    expect(onOperation).not.toHaveBeenCalled()
  })

  it('shows duplicate Placeholders on a Bridge that can operate but not insert', () => {
    const { adminSession, onPlaceholder } = connectOperating({
      adminCaps: ['operation', 'refresh', 'select'],
      bridgeCaps: ['operation', 'refresh', 'select'],
    })
    expect(adminSession.placeholder('layout', 1, 'Content')).toBe(true)
    expect(onPlaceholder).toHaveBeenCalledWith('layout', 1, 'Content')
  })
})

describe('inline editing', () => {
  function connectInline(options: { adminCaps?: string[]; bridgeCaps?: string[] } = {}) {
    const { admin, canvas } = linkedWindows()
    const onEdit = vi.fn()
    const onPatch = vi.fn()
    const onEditable = vi.fn()
    const adminSession = createAdminSession({
      capabilities: options.adminCaps,
      onEdit,
      onPatch,
      peer: () => canvas,
      peerOrigin: canvas.origin,
      self: admin,
    })
    const bridgeSession = createBridgeSession({
      capabilities: options.bridgeCaps,
      onEditable,
      onRefresh: vi.fn(),
      peer: () => canvas.parent,
      peerOrigin: admin.origin,
      self: canvas,
    })
    return { adminSession, bridgeSession, onEdit, onEditable, onPatch }
  }

  it('asks the admin about a Field Marker and carries the answer back', () => {
    const { adminSession, bridgeSession, onEdit, onEditable } = connectInline()
    expect(bridgeSession.edit('layout.0.heading', 'Hello')).toBe(true)
    expect(onEdit).toHaveBeenCalledWith('layout.0.heading', 'Hello')
    expect(adminSession.editable('layout.0.heading', { multiline: false, ok: true })).toBe(true)
    expect(onEditable).toHaveBeenCalledWith('layout.0.heading', { multiline: false, ok: true })
    adminSession.editable('layout.0.body', { ok: false, reason: 'mismatch' })
    expect(onEditable).toHaveBeenLastCalledWith('layout.0.body', { ok: false, reason: 'mismatch' })
  })

  it('carries typed text to the admin', () => {
    const { bridgeSession, onPatch } = connectInline()
    expect(bridgeSession.patch('layout.0.heading', 'Hello!')).toBe(true)
    expect(onPatch).toHaveBeenCalledWith('layout.0.heading', 'Hello!')
  })

  it('is not used with an admin that did not advertise inline', () => {
    const { bridgeSession, onEdit, onPatch } = connectInline({
      adminCaps: ['insert', 'operation', 'refresh', 'select'],
    })
    expect(bridgeSession.edit('layout.0.heading', 'Hello')).toBe(false)
    expect(bridgeSession.patch('layout.0.heading', 'Hello!')).toBe(false)
    expect(onEdit).not.toHaveBeenCalled()
    expect(onPatch).not.toHaveBeenCalled()
  })

  it('does not answer a Bridge that did not advertise inline', () => {
    const { adminSession, onEditable } = connectInline({
      bridgeCaps: ['insert', 'operation', 'refresh', 'select'],
    })
    expect(adminSession.editable('layout.0.heading', { multiline: false, ok: true })).toBe(false)
    expect(onEditable).not.toHaveBeenCalled()
  })
})

describe('validation errors', () => {
  function connectErrors(options: { adminCaps?: string[]; bridgeCaps?: string[] } = {}) {
    const { admin, canvas } = linkedWindows()
    const onErrors = vi.fn()
    const adminSession = createAdminSession({
      capabilities: options.adminCaps,
      peer: () => canvas,
      peerOrigin: canvas.origin,
      self: admin,
    })
    createBridgeSession({
      capabilities: options.bridgeCaps,
      onErrors,
      onRefresh: vi.fn(),
      peer: () => canvas.parent,
      peerOrigin: admin.origin,
      self: canvas,
    })
    return { adminSession, onErrors }
  }

  it('carries the error Paths to the Bridge, and clears them with an empty list', () => {
    const { adminSession, onErrors } = connectErrors()
    expect(adminSession.errors(['layout.0.heading'])).toBe(true)
    expect(onErrors).toHaveBeenCalledWith(['layout.0.heading'])
    adminSession.errors([])
    expect(onErrors).toHaveBeenLastCalledWith([])
  })

  it('is not sent to a Bridge that did not advertise errors', () => {
    const { adminSession, onErrors } = connectErrors({ bridgeCaps: ['refresh', 'select'] })
    expect(adminSession.errors(['layout.0.heading'])).toBe(false)
    expect(onErrors).not.toHaveBeenCalled()
  })
})
