import type {
  AccessArgs,
  AccessResult,
  PayloadRequest,
  SanitizedCollectionConfig,
  SanitizedConfig,
} from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { DEMO_USER_EMAIL } from '@/demo/settings'

/**
 * Builds the demo's real Payload config (no database connection) with the given environment, so
 * the access rules are checked as the sandbox actually wires them, plugin collections included.
 */
async function loadConfig(env: Record<string, string>): Promise<SanitizedConfig> {
  vi.resetModules()
  for (const [key, value] of Object.entries(env)) vi.stubEnv(key, value)
  const { default: config } = await import('@/payload.config')
  vi.unstubAllEnvs()
  return config
}

const demoUser = { id: 7, email: DEMO_USER_EMAIL, collection: 'users' }
const adminUser = { id: 1, email: 'dev@payloadcms.com', collection: 'users' }

type Operation = 'create' | 'read' | 'update' | 'delete' | 'unlock'

const reqFor = (user: object | null, headers: Record<string, string> = {}) =>
  ({ user, headers: new Headers(headers), payloadAPI: 'REST' }) as unknown as PayloadRequest

function collectionOf(config: SanitizedConfig, slug: string): SanitizedCollectionConfig {
  const collection = config.collections.find((c) => c.slug === slug)
  if (!collection) throw new Error(`No collection ${slug}`)
  return collection
}

async function canDo(
  config: SanitizedConfig,
  slug: string,
  operation: Operation,
  user: object | null,
  data?: Record<string, unknown>,
): Promise<AccessResult> {
  const access = collectionOf(config, slug).access[operation]
  return access({ req: reqFor(user), data } as AccessArgs)
}

describe('demo sandbox access (DEMO_MODE=true)', () => {
  let config: SanitizedConfig

  beforeAll(async () => {
    config = await loadConfig({ DEMO_MODE: 'true', DEMO_RATE_LIMIT_WRITES: '3' })
  })

  it('signs visitors in as the demo user, never anyone else', () => {
    expect(config.admin.autoLogin).toEqual({ email: DEMO_USER_EMAIL, prefillOnly: false })
  })

  it('lets the demo user create and edit page drafts', async () => {
    expect(await canDo(config, 'pages', 'create', demoUser)).toBe(true)
    expect(await canDo(config, 'pages', 'update', demoUser, { _status: 'draft' })).toBe(true)
    expect(await canDo(config, 'pages', 'read', demoUser)).toBe(true)
  })

  it("doesn't let the demo user publish or delete pages", async () => {
    expect(await canDo(config, 'pages', 'update', demoUser, { _status: 'published' })).toBe(false)
    expect(await canDo(config, 'pages', 'create', demoUser, { _status: 'published' })).toBe(false)
    expect(await canDo(config, 'pages', 'delete', demoUser)).toBe(false)
  })

  it.each(['users', 'media', 'categories', 'posts', 'forms', 'redirects', 'search'])(
    "doesn't let the demo user create, update or delete %s",
    async (slug) => {
      for (const operation of ['create', 'update', 'delete'] as const) {
        expect(await canDo(config, slug, operation, demoUser)).toBe(false)
      }
    },
  )

  it("doesn't let the demo user create media folders", async () => {
    expect(await canDo(config, 'payload-folders', 'create', demoUser)).toBe(false)
  })

  it('lets the demo user browse media and categories for page editing', async () => {
    expect(await canDo(config, 'media', 'read', demoUser)).toBe(true)
    expect(await canDo(config, 'categories', 'read', demoUser)).toBe(true)
  })

  it('lets the demo user read only its own account, and not unlock others', async () => {
    expect(await canDo(config, 'users', 'read', demoUser)).toEqual({ id: { equals: demoUser.id } })
    expect(await canDo(config, 'users', 'unlock', demoUser)).toBe(false)
  })

  it('keeps the site contact form working for visitors', async () => {
    expect(await canDo(config, 'form-submissions', 'create', demoUser)).toBe(true)
  })

  it("doesn't let the demo user change the header or footer", async () => {
    for (const global of config.globals) {
      const req = reqFor(demoUser)
      expect(await global.access.update({ req } as AccessArgs)).toBe(false)
      expect(await global.access.read({ req } as AccessArgs)).toBe(true)
    }
  })

  it('hides users and settings from the demo user, but not from an admin', () => {
    const hidden = (hiddenOption: unknown, user: object) =>
      typeof hiddenOption === 'function' ? hiddenOption({ user }) : Boolean(hiddenOption)

    for (const slug of ['users', 'redirects', 'forms', 'form-submissions', 'search']) {
      const { admin } = collectionOf(config, slug)
      expect(hidden(admin.hidden, demoUser), slug).toBe(true)
      expect(hidden(admin.hidden, adminUser), slug).toBe(false)
    }
    for (const global of config.globals) {
      expect(hidden(global.admin.hidden, demoUser), global.slug).toBe(true)
      expect(hidden(global.admin.hidden, adminUser), global.slug).toBe(false)
    }
    expect(hidden(collectionOf(config, 'pages').admin.hidden, demoUser)).toBe(false)
  })

  it("doesn't let the demo user run jobs", async () => {
    const run = config.jobs.access?.run
    expect(run).toBeDefined()
    expect(await run!({ req: reqFor(demoUser) })).toBe(false)
    expect(await run!({ req: reqFor(adminUser) })).toBe(true)
  })

  it('leaves an admin unrestricted', async () => {
    for (const slug of ['users', 'media', 'categories', 'posts']) {
      for (const operation of ['create', 'update', 'delete'] as const) {
        expect(await canDo(config, slug, operation, adminUser)).toBe(true)
      }
    }
    expect(await canDo(config, 'pages', 'update', adminUser, { _status: 'published' })).toBe(true)
    expect(await canDo(config, 'pages', 'delete', adminUser)).toBe(true)
  })

  describe('write rate limit', () => {
    const runHooks = async (slug: string, operation: string, req: PayloadRequest) => {
      const collection = collectionOf(config, slug)
      for (const hook of collection.hooks.beforeOperation) {
        await hook({ args: {}, collection, context: {}, operation, req } as never)
      }
    }

    it('refuses writes over the limit from one address with a 429', async () => {
      const req = reqFor(demoUser, { 'x-forwarded-for': '203.0.113.10' })

      for (let i = 0; i < 3; i++) await runHooks('pages', 'update', req)
      await expect(runHooks('media', 'create', req)).rejects.toMatchObject({ status: 429 })

      // Another visitor isn't affected.
      const other = reqFor(demoUser, { 'x-forwarded-for': '203.0.113.11' })
      await expect(runHooks('pages', 'update', other)).resolves.toBeUndefined()
    })

    it("doesn't count reads or server-side Local API writes", async () => {
      const req = reqFor(demoUser, { 'x-forwarded-for': '203.0.113.12' })
      for (let i = 0; i < 10; i++) await runHooks('pages', 'read', req)

      const local = { ...reqFor(null, { 'x-forwarded-for': '203.0.113.12' }), payloadAPI: 'local' }
      for (let i = 0; i < 10; i++) await runHooks('pages', 'create', local as PayloadRequest)

      await expect(runHooks('pages', 'update', req)).resolves.toBeUndefined()
    })
  })
})

describe('without DEMO_MODE', () => {
  let config: SanitizedConfig

  beforeAll(async () => {
    config = await loadConfig({ DEMO_MODE: '' })
  })

  afterAll(() => {
    vi.resetModules()
  })

  it('has no auto-login and no demo restrictions', async () => {
    expect(config.admin.autoLogin).toBeFalsy()
    expect(await canDo(config, 'media', 'create', demoUser)).toBe(true)
    expect(await canDo(config, 'pages', 'update', demoUser, { _status: 'published' })).toBe(true)
    expect(collectionOf(config, 'users').admin.hidden).toBeFalsy()
  })
})
