/**
 * The message set spoken between the Editor Pane (admin) and the Bridge (Canvas) over
 * `postMessage`. Every message carries the protocol name and version; the payload of each known
 * type is validated at runtime, because anything can post to a window.
 */

import { MAX_ERRORS } from '../errors'
import { INLINE_REFUSALS, type InlineRefusal } from '../inline'
import { BLOCK_OPERATIONS, type BlockOperation, isPath } from '../path'

export const PROTOCOL = 'payload-onpage'
export const PROTOCOL_VERSION = 1

/** What each side can do. Messages for a capability are sent only if the peer advertised it. */
export type Capability = 'errors' | 'inline' | 'insert' | 'operation' | 'refresh' | 'select'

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

/** Bridge → admin: the editor asked to add a Block to the Drop Zone at `path`, at `index`. */
export type InsertMessage = Envelope & { index: number; path: string; type: 'insert' }
/**
 * Admin → Bridge: a Block was added at `index` of the Drop Zone at `path`; show a Placeholder
 * labelled `label` there until the refreshed page renders the real Block.
 */
export type PlaceholderMessage = Envelope & {
  index: number
  label: string
  path: string
  type: 'placeholder'
}

/** Bridge → admin: the editor asked to move, duplicate or delete the Block at `path`. */
export type OperationMessage = Envelope & { op: BlockOperation; path: string; type: 'operation' }

/**
 * Bridge → admin: the editor clicked the Field Marker for `path`, which shows `text` (null if the
 * element doesn't hold a single text node). Answered with `editable`.
 */
export type EditMessage = Envelope & { path: string; text: null | string; type: 'edit' }
/**
 * Admin → Bridge: whether the Field Marker for `path` can be edited in place. If not, the admin
 * has focused the field in the Form Column instead.
 */
export type EditableMessage = Envelope & {
  /** With `ok`: a textarea, so line breaks are allowed. */
  multiline?: boolean
  ok: boolean
  path: string
  /** Without `ok`: why not. */
  reason?: InlineRefusal
  type: 'editable'
}
/** Bridge → admin: the editor typed into the Inline Field at `path`; its value is now `value`. */
export type PatchMessage = Envelope & { path: string; type: 'patch'; value: string }
/**
 * Admin → Bridge: the fields that currently show a validation error, by Path (empty once they are
 * fixed). Replaces the previous list.
 */
export type ErrorsMessage = Envelope & { paths: string[]; type: 'errors' }

export type BridgeToAdmin =
  EditMessage | HelloMessage | InsertMessage | OperationMessage | PatchMessage | SelectMessage
export type AdminToBridge =
  | EditableMessage
  | ErrorsMessage
  | PlaceholderMessage
  | RefreshMessage
  | SelectMessage
  | WelcomeMessage
export type Message = AdminToBridge | BridgeToAdmin
export type MessageType = Message['type']

export const BRIDGE_TO_ADMIN = [
  'hello',
  'insert',
  'operation',
  'select',
  'edit',
  'patch',
] as const satisfies readonly BridgeToAdmin['type'][]
export const ADMIN_TO_BRIDGE = [
  'welcome',
  'refresh',
  'select',
  'placeholder',
  'editable',
  'errors',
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

const MAX_INDEX = 10_000
const isRowIndex = (value: unknown) =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_INDEX
const isLabel = (value: unknown) => typeof value === 'string' && value.length <= 200
const MAX_TEXT = 100_000
const isText = (value: unknown) => typeof value === 'string' && value.length <= MAX_TEXT

const payloadValidators: Record<MessageType, (data: Record<string, unknown>) => boolean> = {
  edit: (data) => isPath(data.path) && (data.text === null || isText(data.text)),
  editable: (data) =>
    isPath(data.path) &&
    (data.ok === true
      ? typeof data.multiline === 'boolean'
      : data.ok === false && (INLINE_REFUSALS as readonly unknown[]).includes(data.reason)),
  errors: (data) =>
    Array.isArray(data.paths) && data.paths.length <= MAX_ERRORS && data.paths.every(isPath),
  hello: (data) => isCapabilityList(data.capabilities),
  insert: (data) => isPath(data.path) && isRowIndex(data.index),
  patch: (data) => isPath(data.path) && isText(data.value),
  operation: (data) =>
    isPath(data.path) && (BLOCK_OPERATIONS as readonly unknown[]).includes(data.op),
  placeholder: (data) => isPath(data.path) && isRowIndex(data.index) && isLabel(data.label),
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
