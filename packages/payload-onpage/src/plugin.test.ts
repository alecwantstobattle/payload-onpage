import type { CollectionConfig, Config, LivePreviewConfig, PayloadRequest } from 'payload'
import { describe, expect, it } from 'vitest'

import { defaultBreakpoints } from './breakpoints'
import { EDITOR_PANE_COMPONENT, onpage } from './plugin'
import { PREVIEW_ENDPOINT_PATH } from './preview'

const pages = (overrides: Partial<CollectionConfig> = {}): CollectionConfig => ({
  slug: 'pages',
  fields: [{ name: 'slug', type: 'text' }],
  versions: { drafts: { autosave: true } },
  ...overrides,
})

const configWith = (collections: CollectionConfig[], extra: Partial<Config> = {}) =>
  ({ collections, ...extra }) as unknown as Config

const run = (config: Config, options: Parameters<typeof onpage>[0] = { collections: ['pages'] }) =>
  onpage(options)(config) as Config

const enabledPages = (config: Config) => config.collections!.find((c) => c.slug === 'pages')!

type URLFn = Extract<NonNullable<LivePreviewConfig['url']>, (...args: never[]) => unknown>
const callURL = (config: Config, data: Record<string, unknown>, locale?: string) =>
  (enabledPages(config).admin!.livePreview!.url as URLFn)({
    collectionConfig: undefined,
    data,
    globalConfig: undefined,
    locale: { code: locale as string, label: '' },
    payload: undefined as never,
    req: {} as PayloadRequest,
  })

describe('onpage config validation', () => {
  it('fails clearly when an enabled collection has no drafts', () => {
    expect(() => run(configWith([pages({ versions: undefined })]))).toThrow(
      /collection "pages" must enable drafts with autosave/,
    )
  })

  it('fails clearly when drafts are on but autosave is off', () => {
    expect(() => run(configWith([pages({ versions: { drafts: true } })]))).toThrow(
      /collection "pages" must enable drafts with autosave/,
    )
    expect(() => run(configWith([pages({ versions: { drafts: { autosave: false } } })]))).toThrow(
      /must enable drafts with autosave/,
    )
  })

  it('fails when an enabled collection does not exist', () => {
    expect(() => run(configWith([pages()]), { collections: ['posts'] })).toThrow(
      /collection "posts" is not in your Payload config/,
    )
  })

  it('fails when the collection replaces the whole document view', () => {
    const root = pages({
      admin: { components: { views: { edit: { root: { Component: './Custom' } } } } },
    })
    expect(() => run(configWith([root]))).toThrow(/views\.edit\.root/)
  })

  it('rejects reserved or duplicate breakpoint names', () => {
    const bp = { name: 'responsive', label: 'R', width: 1, height: 1 }
    expect(() => run(configWith([pages()]), { breakpoints: [bp], collections: ['pages'] })).toThrow(
      /reserved/,
    )
    const dup = { name: 'a', label: 'A', width: 1, height: 1 }
    expect(() =>
      run(configWith([pages()]), { breakpoints: [dup, dup], collections: ['pages'] }),
    ).toThrow(/more than once/)
  })
})

describe('onpage config output', () => {
  it('replaces the Live Preview slot only for enabled collections', () => {
    const posts = pages({ slug: 'posts' })
    const out = run(configWith([pages(), posts]))
    expect(enabledPages(out).admin?.components?.views?.edit?.livePreview).toEqual({
      Component: EDITOR_PANE_COMPONENT,
    })
    expect(out.collections!.find((c) => c.slug === 'posts')).toBe(posts)
  })

  it('keeps other edit views', () => {
    const custom = pages({
      admin: { components: { views: { edit: { api: { Component: './Api' } } } } },
    })
    const edit = enabledPages(run(configWith([custom]))).admin?.components?.views?.edit
    expect(edit?.api).toEqual({ Component: './Api' })
  })

  it('adds the preview endpoint', () => {
    const out = run(configWith([pages()], { endpoints: [] }))
    expect(out.endpoints?.map((e) => e.path)).toEqual([PREVIEW_ENDPOINT_PATH])
  })

  it('points Live Preview at the preview endpoint with the path and locale', () => {
    const out = run(configWith([pages()]))
    expect(callURL(out, { slug: 'about' }, 'es')).toBe(
      '/api/onpage/preview?path=%2Fabout&locale=es',
    )
    expect(callURL(out, { slug: 'about' })).toBe('/api/onpage/preview?path=%2Fabout')
    expect(callURL(out, {})).toBeNull()
  })

  it('uses the path option and a custom API route', () => {
    const out = run(configWith([pages()], { routes: { api: '/cms-api' } }), {
      collections: ['pages'],
      path: ({ data }) => (data.slug === 'home' ? '/' : `/p/${String(data.slug)}`),
    })
    expect(callURL(out, { slug: 'home' })).toBe('/cms-api/onpage/preview?path=%2F')
    expect(callURL(out, { slug: 'x' })).toBe('/cms-api/onpage/preview?path=%2Fp%2Fx')
  })

  it('keeps a Live Preview URL the developer already set', () => {
    const url = () => '/my-preview'
    const own = run(configWith([pages({ admin: { livePreview: { url } } })]))
    expect(enabledPages(own).admin?.livePreview?.url).toBe(url)

    const viaRoot = run(
      configWith([pages()], { admin: { livePreview: { collections: ['pages'], url: '/root' } } }),
    )
    expect(enabledPages(viaRoot).admin?.livePreview).not.toHaveProperty('url')
  })

  it('applies breakpoints from options, else keeps configured ones, else defaults', () => {
    const custom = [{ name: 'laptop', label: 'Laptop', width: 1280, height: 800 }]
    const fromOptions = run(configWith([pages()]), { breakpoints: custom, collections: ['pages'] })
    expect(enabledPages(fromOptions).admin?.livePreview?.breakpoints).toEqual(custom)

    const rootBps = run(configWith([pages()], { admin: { livePreview: { breakpoints: custom } } }))
    expect(enabledPages(rootBps).admin?.livePreview).not.toHaveProperty('breakpoints')

    expect(enabledPages(run(configWith([pages()]))).admin?.livePreview?.breakpoints).toEqual(
      defaultBreakpoints,
    )
  })
})
