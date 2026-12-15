/** A fake window: an EventTarget that receives messages, plus a recorded postMessage. */
export class FakeWindow extends EventTarget {
  origin: string
  parent: FakeWindow
  sent: { message: unknown; targetOrigin: string }[] = []
  /** The window that postMessage delivers to; set by `link`. */
  peer?: FakeWindow

  constructor(origin: string) {
    super()
    this.origin = origin
    this.parent = this
  }

  postMessage(message: unknown, targetOrigin: string) {
    this.sent.push({ message, targetOrigin })
    // Like a browser: the message arrives at this window, from the sender (its peer).
    if (targetOrigin !== '*' && targetOrigin !== this.origin) {
      return
    }
    deliver(this, message, this.peer?.origin ?? 'null', this.peer ?? null)
  }
}

export function deliver(to: EventTarget, data: unknown, origin: string, source: unknown) {
  const event = new Event('message')
  Object.assign(event, { data, origin, source })
  to.dispatchEvent(event)
}

/** An admin window holding a Canvas iframe whose parent is the admin. */
export function linkedWindows(adminOrigin = 'https://admin.test', canvasOrigin = adminOrigin) {
  const admin = new FakeWindow(adminOrigin)
  const canvas = new FakeWindow(canvasOrigin)
  canvas.parent = admin
  // admin.postMessage is called by the Bridge (peer = canvas); canvas.postMessage by the admin.
  admin.peer = canvas
  canvas.peer = admin
  return { admin, canvas }
}
