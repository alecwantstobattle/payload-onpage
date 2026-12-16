import type {
  Access,
  AccessArgs,
  CollectionBeforeOperationHook,
  CollectionConfig,
  Config,
  GlobalConfig,
  Plugin,
} from 'payload'
import { APIError } from 'payload'

import { ensureDemoUser } from './ensureDemoUser'
import { clientAddress, createRateLimiter, type RateLimiter } from './rateLimit'
import { DEMO_USER_EMAIL, isDemoUser, type RateLimitSettings } from './settings'

type WriteOperation = 'create' | 'update' | 'delete'

/**
 * What the demo user may write. Every other collection, including ones a plugin adds later, is
 * read-only for it. Form submissions stay open so the site's contact form works for visitors.
 */
const DEMO_WRITABLE: Record<string, WriteOperation[]> = {
  pages: ['create', 'update'],
  'form-submissions': ['create'],
}

/** Collections the demo user doesn't see in the admin. All globals are hidden too. */
const HIDDEN_FROM_DEMO = new Set(['users', 'redirects', 'forms', 'form-submissions', 'search'])

/** Operations that change something, so they count towards the rate limit. */
const RATE_LIMITED_OPERATIONS = new Set<string>([
  'autosave',
  'create',
  'delete',
  'forgotPassword',
  'login',
  'resetPassword',
  'restoreVersion',
  'update',
])

/** Payload's own default when a collection sets no access function: any signed-in user. */
const runAccess = (access: Access | undefined, args: AccessArgs) =>
  access ? access(args) : Boolean(args.req.user)

export const denyDemo =
  (access: Access | undefined): Access =>
  (args) =>
    isDemoUser(args.req.user) ? false : runAccess(access, args)

/**
 * The demo user saves drafts but can't publish or unpublish, nor create a page already published.
 * Payload asks `update` with `_status: 'published'` to decide whether to show the Publish and
 * Unpublish buttons.
 */
export const denyDemoPublish =
  (access: Access | undefined): Access =>
  (args) =>
    isDemoUser(args.req.user) && args.data?._status === 'published'
      ? false
      : runAccess(access, args)

/** The demo user can read its own account and no other. */
export const demoReadsOnlyItself =
  (access: Access | undefined): Access =>
  (args) => {
    const { user } = args.req
    if (user && isDemoUser(user)) return { id: { equals: user.id } }
    return runAccess(access, args)
  }

type Hidden = boolean | ((args: { user: unknown }) => boolean) | undefined

const hideFromDemo =
  (hidden: Hidden) =>
  ({ user }: { user: unknown }): boolean =>
    isDemoUser(user) || (typeof hidden === 'function' ? hidden({ user }) : Boolean(hidden))

export const rateLimitWrites =
  (limiter: RateLimiter): CollectionBeforeOperationHook =>
  ({ operation, req }) => {
    // The Local API is server code (seeding, the nightly reset), never a visitor.
    if (!RATE_LIMITED_OPERATIONS.has(operation) || req.payloadAPI === 'local') return

    const result = limiter.hit(clientAddress(req.headers))
    if (!result.allowed) {
      throw new APIError(
        `Too many changes in a short time. Try again in ${result.retryAfterSeconds} seconds.`,
        429,
      )
    }
  }

export function restrictCollection<T extends Omit<CollectionConfig, 'trash'>>(
  collection: T,
  limiter: RateLimiter,
): T {
  const writable = DEMO_WRITABLE[collection.slug] ?? []
  const access = collection.access ?? {}
  const writeAccess = (operation: WriteOperation): Access | undefined => {
    if (!writable.includes(operation)) return denyDemo(access[operation])
    // Pages are drafts-only for the demo user, whether it creates or updates one.
    return collection.slug === 'pages' ? denyDemoPublish(access[operation]) : access[operation]
  }

  return {
    ...collection,
    access: {
      ...access,
      create: writeAccess('create'),
      delete: writeAccess('delete'),
      update: writeAccess('update'),
      ...(collection.auth
        ? { read: demoReadsOnlyItself(access.read), unlock: denyDemo(access.unlock) }
        : {}),
    },
    admin: {
      ...collection.admin,
      ...(HIDDEN_FROM_DEMO.has(collection.slug)
        ? { hidden: hideFromDemo(collection.admin?.hidden as Hidden) }
        : {}),
    },
    hooks: {
      ...collection.hooks,
      beforeOperation: [...(collection.hooks?.beforeOperation ?? []), rateLimitWrites(limiter)],
    },
  }
}

export function restrictGlobal(global: GlobalConfig): GlobalConfig {
  return {
    ...global,
    access: {
      ...global.access,
      update: denyDemo(global.access?.update),
    },
    admin: {
      ...global.admin,
      hidden: hideFromDemo(global.admin?.hidden as Hidden),
    },
  }
}

/**
 * Turns the demo into the public sandbox: visitors are signed in as the demo user, who can edit
 * pages and nothing else, and writes are rate limited. Add it last, so it also covers collections
 * that other plugins add.
 */
export const demoSandbox =
  ({ rateLimit }: { rateLimit: RateLimitSettings }): Plugin =>
  (config: Config): Config => {
    const limiter = createRateLimiter(rateLimit)

    return {
      ...config,
      admin: {
        ...config.admin,
        // Payload signs in any request that has no valid token as this user, so visitors never
        // see a login form. It is always the demo account, never an admin.
        autoLogin: { email: DEMO_USER_EMAIL, prefillOnly: false },
      },
      collections: (config.collections ?? []).map((collection) =>
        restrictCollection(collection, limiter),
      ),
      globals: (config.globals ?? []).map(restrictGlobal),
      folders:
        config.folders === false
          ? false
          : {
              ...config.folders,
              collectionOverrides: [
                ...(config.folders?.collectionOverrides ?? []),
                ({ collection }) => restrictCollection(collection, limiter),
              ],
            },
      onInit: async (payload) => {
        await config.onInit?.(payload)
        await ensureDemoUser(payload)
      },
    }
  }
