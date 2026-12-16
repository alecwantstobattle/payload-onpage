/**
 * Settings for the public demo sandbox. Everything in `src/demo` is off unless `DEMO_MODE=true`,
 * so local development, CI and the e2e suite run the plain demo.
 */

/** The shared account every visitor is signed in as. Its password is random and never used. */
export const DEMO_USER_EMAIL = 'demo@example.com'

export const isDemoMode = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.DEMO_MODE === 'true'

export const isDemoUser = (user: unknown): boolean =>
  typeof user === 'object' &&
  user !== null &&
  'email' in user &&
  (user as { email?: unknown }).email === DEMO_USER_EMAIL

export interface RateLimitSettings {
  /** Writes allowed per client address in each window. */
  limit: number
  windowMs: number
}

const positiveInteger = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}

/**
 * Defaults to 300 writes a minute per address: generous enough for autosave while someone types
 * quickly (the pages collection autosaves every 100 ms), tight enough to stop a script.
 */
export const rateLimitSettings = (env: NodeJS.ProcessEnv = process.env): RateLimitSettings => ({
  limit: positiveInteger(env.DEMO_RATE_LIMIT_WRITES, 300),
  windowMs: positiveInteger(env.DEMO_RATE_LIMIT_WINDOW_SECONDS, 60) * 1000,
})
