import type { PayloadRequest } from 'payload'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const enable = vi.fn()
vi.mock('next/headers', () => ({ draftMode: async () => ({ enable }) }))

const { buildPreviewURL, isSafeRedirectPath, previewHandler, withLocale } =
  await import('./preview')

const request = ({ query = '', user }: { query?: string; user?: { collection: string } | null }) =>
  ({
    payload: { config: { admin: { user: 'users' } } },
    searchParams: new URLSearchParams(query),
    user: user ?? null,
  }) as unknown as PayloadRequest

const admin = { collection: 'users' }

describe('preview endpoint', () => {
  beforeEach(() => enable.mockClear())

  it('refuses unauthenticated requests without entering draft mode', async () => {
    const res = await previewHandler(request({ query: 'path=/about' }))
    expect(res.status).toBe(401)
    expect(enable).not.toHaveBeenCalled()
  })

  it('refuses users who are not admin users', async () => {
    const res = await previewHandler(
      request({ query: 'path=/about', user: { collection: 'customers' } }),
    )
    expect(res.status).toBe(401)
    expect(enable).not.toHaveBeenCalled()
  })

  it.each(['', 'about', '//evil.example', '/\\evil.example', 'https://evil.example/'])(
    'refuses the unsafe path %j',
    async (path) => {
      const res = await previewHandler(
        request({ query: new URLSearchParams({ path }).toString(), user: admin }),
      )
      expect(res.status).toBe(400)
      expect(enable).not.toHaveBeenCalled()
    },
  )

  it('enters draft mode and redirects to the page with the locale', async () => {
    const res = await previewHandler(
      request({
        query: buildPreviewURL({ apiRoute: '/api', locale: 'es', path: '/about?x=1' })
          .split('?')
          .slice(1)
          .join('?'),
        user: admin,
      }),
    )
    expect(enable).toHaveBeenCalledOnce()
    expect(res.status).toBe(307)
    expect(res.headers.get('Location')).toBe('/about?x=1&locale=es')
    expect(res.headers.get('Cache-Control')).toBe('no-store')
  })
})

describe('preview URL helpers', () => {
  it('builds the endpoint URL', () => {
    expect(buildPreviewURL({ apiRoute: '/api/', path: '/' })).toBe('/api/onpage/preview?path=%2F')
  })

  it('only allows root-relative paths', () => {
    expect(isSafeRedirectPath('/')).toBe(true)
    expect(isSafeRedirectPath('/a/b?c=d#e')).toBe(true)
    expect(isSafeRedirectPath('/a\nb')).toBe(false)
  })

  it('adds the locale while keeping the query and hash', () => {
    expect(withLocale('/a?b=1#h', 'fr')).toBe('/a?b=1&locale=fr#h')
    expect(withLocale('/a', undefined)).toBe('/a')
  })
})
