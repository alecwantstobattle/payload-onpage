export interface RateLimitResult {
  allowed: boolean
  remaining: number
  /** Seconds until the window for this key resets. */
  retryAfterSeconds: number
}

export interface RateLimiter {
  /** Counts one request for `key` and says whether it is allowed. */
  hit: (key: string) => RateLimitResult
}

interface Window {
  count: number
  resetAt: number
}

/** Above this many tracked keys, expired windows are swept so memory stays bounded. */
const SWEEP_THRESHOLD = 10_000

/**
 * A fixed-window rate limiter held in memory.
 *
 * The count lives in the server instance, so on a platform that runs several instances each one
 * counts on its own. That is enough to stop one client hammering the demo with writes, at no
 * cost and with no extra service.
 */
export function createRateLimiter({
  limit,
  windowMs,
  now = Date.now,
}: {
  limit: number
  windowMs: number
  now?: () => number
}): RateLimiter {
  const windows = new Map<string, Window>()

  const sweep = (time: number) => {
    for (const [key, window] of windows) {
      if (window.resetAt <= time) windows.delete(key)
    }
  }

  return {
    hit(key) {
      const time = now()
      let window = windows.get(key)

      if (!window || window.resetAt <= time) {
        if (windows.size >= SWEEP_THRESHOLD) sweep(time)
        window = { count: 0, resetAt: time + windowMs }
        windows.set(key, window)
      }

      window.count += 1

      return {
        allowed: window.count <= limit,
        remaining: Math.max(0, limit - window.count),
        retryAfterSeconds: Math.max(1, Math.ceil((window.resetAt - time) / 1000)),
      }
    },
  }
}

/**
 * The client's address, as the hosting proxy reports it. Vercel sets `x-forwarded-for` itself, so
 * a client can't spoof it there. Requests with no address share one bucket.
 */
export function clientAddress(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown'
}
