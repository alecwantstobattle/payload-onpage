import type { BlockOperation } from '../path'

import { type Channel, createChannel, type MessagePeer, type MessageTarget } from './channel'
import {
  ADMIN_TO_BRIDGE,
  BRIDGE_TO_ADMIN,
  type Capability,
  createMessage,
  type HelloMessage,
  type InsertMessage,
  type OperationMessage,
  type PlaceholderMessage,
  type RefreshMessage,
  type SelectMessage,
  type WelcomeMessage,
} from './messages'

/** What this version of each side can do. */
export const BRIDGE_CAPABILITIES: readonly Capability[] = [
  'insert',
  'operation',
  'refresh',
  'select',
]
export const ADMIN_CAPABILITIES: readonly Capability[] = [
  'insert',
  'operation',
  'refresh',
  'select',
]

type SessionOptions = {
  capabilities?: readonly string[]
  onReject?: (reason: 'malformed' | 'unknown-type', data: unknown) => void
  peer: () => MessagePeer | null | undefined
  peerOrigin: string
  self: MessageTarget
}

export type BridgeSession = {
  /** The admin's capabilities once the handshake completes, else null. */
  readonly adminCapabilities: readonly string[] | null
  close(): void
  /** Asks the admin to add a Block to a Drop Zone. False if it can't. */
  insert(path: string, index: number): boolean
  /** Asks the admin to move, duplicate or delete a Block. False if it can't. */
  operate(op: BlockOperation, path: string): boolean
  /** Tells the admin the editor selected a Block on the Canvas. False if it can't take it. */
  select(path: null | string): boolean
}

/** The Canvas side: says hello on start, then acts on the admin's messages. */
export function createBridgeSession(
  options: SessionOptions & {
    onConnect?: (adminCapabilities: readonly string[]) => void
    onPlaceholder?: (path: string, index: number, label: string) => void
    onRefresh: () => void
    onSelect?: (path: null | string, reveal: boolean) => void
  },
): BridgeSession {
  const capabilities = options.capabilities ?? BRIDGE_CAPABILITIES
  let adminCapabilities: readonly string[] | null = null

  const channel = createChannel({
    accept: ADMIN_TO_BRIDGE,
    onMessage: (message) => {
      switch (message.type) {
        case 'welcome':
          adminCapabilities = message.capabilities
          options.onConnect?.(adminCapabilities)
          break
        case 'refresh':
          if (capabilities.includes('refresh')) {
            options.onRefresh()
          }
          break
        case 'select':
          if (capabilities.includes('select')) {
            options.onSelect?.(message.path, message.reveal ?? false)
          }
          break
        case 'placeholder':
          if (capabilities.includes('insert') || capabilities.includes('operation')) {
            options.onPlaceholder?.(message.path, message.index, message.label)
          }
          break
      }
    },
    onReject: options.onReject,
    peer: options.peer,
    peerOrigin: options.peerOrigin,
    self: options.self,
  })

  channel.send(createMessage<HelloMessage>('hello', { capabilities: [...capabilities] }))

  return {
    get adminCapabilities() {
      return adminCapabilities
    },
    close: () => channel.close(),
    insert: (path, index) =>
      Boolean(adminCapabilities?.includes('insert')) &&
      channel.send(createMessage<InsertMessage>('insert', { index, path })),
    operate: (op, path) =>
      Boolean(adminCapabilities?.includes('operation')) &&
      channel.send(createMessage<OperationMessage>('operation', { op, path })),
    select: (path) =>
      Boolean(adminCapabilities?.includes('select')) &&
      channel.send(createMessage<SelectMessage>('select', { path })),
  }
}

export type AdminSession = {
  /** The Bridge's capabilities once it said hello, else null. */
  readonly bridgeCapabilities: readonly string[] | null
  close(): void
  /** Shows a Placeholder where a Block was just added. False if the Bridge can't. */
  placeholder(path: string, index: number, label: string): boolean
  /** Asks the Bridge to refresh the Canvas. False if no Bridge that can refresh is connected. */
  refresh(): boolean
  /** Forget the Bridge, e.g. when the Canvas navigates; a new hello reconnects. */
  reset(): void
  /**
   * Shows the Selection on the Canvas; `reveal` scrolls the Block into view. False if no Bridge
   * that can select is connected.
   */
  select(path: null | string, options?: { reveal?: boolean }): boolean
}

/** The Editor Pane side: answers the Bridge's hello and sends it commands. */
export function createAdminSession(
  options: SessionOptions & {
    onConnect?: (bridgeCapabilities: readonly string[]) => void
    onInsert?: (path: string, index: number) => void
    onOperation?: (op: BlockOperation, path: string) => void
    onSelect?: (path: null | string) => void
  },
): AdminSession {
  const capabilities = options.capabilities ?? ADMIN_CAPABILITIES
  let bridgeCapabilities: readonly string[] | null = null

  const channel: Channel = createChannel({
    accept: BRIDGE_TO_ADMIN,
    onMessage: (message) => {
      switch (message.type) {
        case 'hello':
          bridgeCapabilities = message.capabilities
          channel.send(
            createMessage<WelcomeMessage>('welcome', { capabilities: [...capabilities] }),
          )
          options.onConnect?.(bridgeCapabilities)
          break
        case 'select':
          if (capabilities.includes('select')) {
            options.onSelect?.(message.path)
          }
          break
        case 'insert':
          if (capabilities.includes('insert')) {
            options.onInsert?.(message.path, message.index)
          }
          break
        case 'operation':
          if (capabilities.includes('operation')) {
            options.onOperation?.(message.op, message.path)
          }
          break
      }
    },
    onReject: options.onReject,
    peer: options.peer,
    peerOrigin: options.peerOrigin,
    self: options.self,
  })

  return {
    get bridgeCapabilities() {
      return bridgeCapabilities
    },
    close: () => channel.close(),
    // Placeholders show inserts and duplicates.
    placeholder: (path, index, label) =>
      Boolean(
        bridgeCapabilities?.includes('insert') || bridgeCapabilities?.includes('operation'),
      ) && channel.send(createMessage<PlaceholderMessage>('placeholder', { index, label, path })),
    refresh: () =>
      Boolean(bridgeCapabilities?.includes('refresh')) &&
      channel.send(createMessage<RefreshMessage>('refresh', {})),
    reset: () => {
      bridgeCapabilities = null
    },
    select: (path, { reveal = false } = {}) =>
      Boolean(bridgeCapabilities?.includes('select')) &&
      channel.send(createMessage<SelectMessage>('select', { path, reveal })),
  }
}
