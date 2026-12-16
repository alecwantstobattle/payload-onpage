import { describe, expect, it } from 'vitest'

import { isAuthorizedCronRequest } from '@/demo/cronAuth'
import { clientAddress, createRateLimiter } from '@/demo/rateLimit'
import { isDemoMode, rateLimitSettings } from '@/demo/settings'

describe('createRateLimiter', () => {
  it('allows up to the limit in a window, then refuses with the time left', () => {
    let time = 0
    const limiter = createRateLimiter({ limit: 3, windowMs: 10_000, now: () => time })

    expect([1, 2, 3].map(() => limiter.hit('a').allowed)).toEqual([true, true, true])

    time = 2_500
    expect(limiter.hit('a')).toEqual({ allowed: false, remaining: 0, retryAfterSeconds: 8 })
  })

  it('starts a fresh window once the old one ends', () => {
    let time = 0
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000, now: () => time })

    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(false)

    time = 1_000
    expect(limiter.hit('a')).toEqual({ allowed: true, remaining: 0, retryAfterSeconds: 1 })
  })

  it('counts each key on its own', () => {
    const limiter = createRateLimiter({ limit: 1, windowMs: 1_000, now: () => 0 })

    expect(limiter.hit('a').allowed).toBe(true)
    expect(limiter.hit('b').allowed).toBe(true)
    expect(limiter.hit('a').allowed).toBe(false)
  })
})

describe('clientAddress', () => {
  it('uses the first x-forwarded-for address', () => {
    const headers = new Headers({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' })
    expect(clientAddress(headers)).toBe('203.0.113.7')
  })

  it('falls back to x-real-ip, then to one shared bucket', () => {
    expect(clientAddress(new Headers({ 'x-real-ip': '198.51.100.2' }))).toBe('198.51.100.2')
    expect(clientAddress(new Headers())).toBe('unknown')
  })
})

describe('demo settings', () => {
  it('is off unless DEMO_MODE is exactly "true"', () => {
    expect(isDemoMode({} as NodeJS.ProcessEnv)).toBe(false)
    expect(isDemoMode({ DEMO_MODE: '1' } as unknown as NodeJS.ProcessEnv)).toBe(false)
    expect(isDemoMode({ DEMO_MODE: 'true' } as unknown as NodeJS.ProcessEnv)).toBe(true)
  })

  it('reads the rate limit from the environment, ignoring invalid values', () => {
    expect(rateLimitSettings({} as NodeJS.ProcessEnv)).toEqual({ limit: 300, windowMs: 60_000 })
    expect(
      rateLimitSettings({
        DEMO_RATE_LIMIT_WRITES: '20',
        DEMO_RATE_LIMIT_WINDOW_SECONDS: '10',
      } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ limit: 20, windowMs: 10_000 })
    expect(
      rateLimitSettings({
        DEMO_RATE_LIMIT_WRITES: '-5',
        DEMO_RATE_LIMIT_WINDOW_SECONDS: 'soon',
      } as unknown as NodeJS.ProcessEnv),
    ).toEqual({ limit: 300, windowMs: 60_000 })
  })
})

describe('isAuthorizedCronRequest', () => {
  const withAuth = (value: string) => new Headers({ authorization: value })

  it('accepts only the exact bearer secret', () => {
    expect(isAuthorizedCronRequest(withAuth('Bearer s3cret'), 's3cret')).toBe(true)
    expect(isAuthorizedCronRequest(withAuth('Bearer wrong!'), 's3cret')).toBe(false)
    expect(isAuthorizedCronRequest(withAuth('s3cret'), 's3cret')).toBe(false)
    expect(isAuthorizedCronRequest(new Headers(), 's3cret')).toBe(false)
  })

  it('refuses everything when no secret is configured', () => {
    expect(isAuthorizedCronRequest(withAuth('Bearer '), undefined)).toBe(false)
    expect(isAuthorizedCronRequest(withAuth('Bearer '), '')).toBe(false)
  })
})
