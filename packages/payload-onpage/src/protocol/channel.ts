import { type Message, type MessageType, parseMessage, type ParseResult } from './messages'

/** Where messages arrive: the window this side runs in. */
export type MessageTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>
/** Where messages go: the peer's window (the iframe's, or the parent). */
export type MessagePeer = { postMessage(message: unknown, targetOrigin: string): void }

export type ChannelOptions<In extends MessageType> = {
  /** Message types this side handles. Anything else of ours is ignored. */
  accept: readonly In[]
  onMessage: (message: Extract<Message, { type: In }>) => void
  /** Called for messages that were ours but rejected; for logging and tests. */
  onReject?: (reason: 'malformed' | 'unknown-type', data: unknown) => void
  /** The peer's window; read on every message, since an iframe's window changes on reload. */
  peer: () => MessagePeer | null | undefined
  /** The only origin messages are accepted from and sent to. */
  peerOrigin: string
  self: MessageTarget
}

export type Channel = {
  close(): void
  /** Returns false when there is no peer window to send to. */
  send(message: Message): boolean
}

/**
 * A `postMessage` channel to one peer. Accepts messages only from that peer's window and origin,
 * validates them, and passes known ones to `onMessage`.
 */
export function createChannel<In extends MessageType>(options: ChannelOptions<In>): Channel {
  const { accept, onMessage, onReject, peer, peerOrigin, self } = options

  const listener = (event: Event) => {
    const { data, origin, source } = event as MessageEvent
    if (origin !== peerOrigin) {
      return
    }
    const expected = peer()
    if (!expected || source !== expected) {
      return
    }
    const result: ParseResult<Extract<Message, { type: In }>> = parseMessage(data, accept)
    if (result.ok) {
      onMessage(result.message)
    } else if (result.reason !== 'foreign') {
      onReject?.(result.reason, data)
    }
  }

  self.addEventListener('message', listener)

  return {
    close: () => self.removeEventListener('message', listener),
    send: (message) => {
      const target = peer()
      if (!target) {
        return false
      }
      target.postMessage(message, peerOrigin)
      return true
    },
  }
}
