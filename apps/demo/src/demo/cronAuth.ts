import { timingSafeEqual } from 'crypto'

/**
 * Whether a request carries `Authorization: Bearer <secret>`, as Vercel Cron sends when the
 * project has a `CRON_SECRET`. With no secret configured, nothing is authorized.
 */
export function isAuthorizedCronRequest(headers: Headers, secret: string | undefined): boolean {
  if (!secret) return false

  const expected = Buffer.from(`Bearer ${secret}`)
  const actual = Buffer.from(headers.get('authorization') ?? '')

  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
