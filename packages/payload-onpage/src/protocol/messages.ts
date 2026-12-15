/**
 * The message set spoken between the Editor Pane (admin) and the Bridge (Canvas) over
 * `postMessage`. Every message carries the protocol name and version; the payload of each known
 * type is validated at runtime, because anything can post to a window.
 */

import { isPath } from '../path'

export const PROTOCOL = 'payload-onpage'
export const PROTOCOL_VERSION = 1

/** What each side can do. Messages for a capability are sent only if the peer advertised it. */
export type Capability = 'refresh' | 'select'

type Envelope = { protocol: typeof PROTOCOL; version: number }

/** Bridge → admin: sent when the Bridge starts. Opens the handshake. */
export type HelloMessage = Envelope & { capabilities: string[]; type: 'hello' }
/** Admin → Bridge: answers `hello`. Completes the handshake. */
export type WelcomeMessage = Envelope & { capabilities: string[]; type: 'welcome' }
/** Admin → Bridge: the document was saved; re-render the Canvas from the server. */
export type RefreshMessage = Envelope & { type: 'refresh' }
/**
 * Either way: the Selection changed to the Block at `path` (null clears it). From the admin,
 * `reveal` asks the Bridge to scroll the Block into view.
 */
export type SelectMessage = Envelope & { path: null | string; reveal?: boolean; type: 'select' }

export type BridgeToAdmin = HelloMessage | SelectMessage
export type AdminToBridge = RefreshMessage | SelectMessage | WelcomeMessage
export type Message = AdminToBridge | BridgeToAdmin
export type MessageType = Message['type']

export const BRIDGE_TO_ADMIN = [
  'hello',
  'select',
] as const satisfies readonly BridgeToAdmin['type'][]
export const ADMIN_TO_BRIDGE = [
  'welcome',
  'refresh',
  'select',
] as const satisfies readonly AdminToBridge['type'][]

type Payload<M extends Message> = Omit<M, keyof Envelope | 'type'>

export function createMessage<M extends Message>(type: M['type'], payload: Payload<M>): M {
  return { ...payload, protocol: PROTOCOL, type, version: PROTOCOL_VERSION } as M
}

export type ParseResult<M extends Message> =
  | { message: M; ok: true }
  | {
      ok: false
      /**
       * `foreign`: not ours (other scripts also use postMessage) — ignore silently.
       * `unknown-type`: ours, but a type this side doesn't handle — ignore (newer peer).
       * `malformed`: ours and a known type, but the payload is invalid — reject.
       */
      reason: 'foreign' | 'malformed' | 'unknown-type'
    }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const MAX_CAPABILITIES = 64
const isCapabilityList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length <= MAX_CAPABILITIES &&
  value.every((c) => typeof c === 'string' && c.length > 0 && c.length <= 64)

const isOptionalBoolean = (value: unknown) => value === undefined || typeof value === 'boolean'

const payloadValidators: Record<MessageType, (data: Record<string, unknown>) => boolean> = {
  hello: (data) => isCapabilityList(data.capabilities),
  refresh: () => true,
  select: (data) => (data.path === null || isPath(data.path)) && isOptionalBoolean(data.reveal),
  welcome: (data) => isCapabilityList(data.capabilities),
}

/** Validates `data` as a message whose type is one of `accept` (the types this side handles). */
export function parseMessage<T extends MessageType>(
  data: unknown,
  accept: readonly T[],
): ParseResult<Extract<Message, { type: T }>> {
  if (!isRecord(data) || data.protocol !== PROTOCOL) {
    return { ok: false, reason: 'foreign' }
  }
  if (
    typeof data.version !== 'number' ||
    !Number.isInteger(data.version) ||
    data.version < 1 ||
    typeof data.type !== 'string'
  ) {
    return { ok: false, reason: 'malformed' }
  }
  if (!(accept as readonly string[]).includes(data.type)) {
    return { ok: false, reason: 'unknown-type' }
  }
  if (!payloadValidators[data.type as T](data)) {
    return { ok: false, reason: 'malformed' }
  }
  return { message: data as Extract<Message, { type: T }>, ok: true }
}
