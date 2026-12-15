import type { Endpoint, PayloadHandler } from 'payload'

/** Mounted under the API route, e.g. `/api/onpage/preview`. */
export const PREVIEW_ENDPOINT_PATH = '/onpage/preview'

/** The Live Preview URL for a document: the preview endpoint, which redirects to `path`. */
export function buildPreviewURL({
  apiRoute,
  locale,
  path,
}: {
  apiRoute: string
  locale?: string
  path: string
}): string {
  const params = new URLSearchParams({ path })
  if (locale) {
    params.set('locale', locale)
  }
  return `${apiRoute.replace(/\/$/, '')}${PREVIEW_ENDPOINT_PATH}?${params.toString()}`
}

/** Only same-origin, root-relative paths: never `//host`, `/\host` or absolute URLs. */
export function isSafeRedirectPath(path: string): boolean {
  return (
    path.startsWith('/') &&
    !path.startsWith('//') &&
    !path.startsWith('/\\') &&
    ![...path].some((ch) => ch.charCodeAt(0) < 0x20)
  )
}

/** Adds `locale` to the path's query string, keeping any existing query and hash. */
export function withLocale(path: string, locale?: string): string {
  if (!locale) {
    return path
  }
  const url = new URL(path, 'http://onpage.invalid')
  url.searchParams.set('locale', locale)
  return `${url.pathname}${url.search}${url.hash}`
}

/**
 * Turns on Next.js draft mode for a signed-in admin user, then redirects to the page with the
 * admin's locale. The Canvas loads this URL, so the page renders the document's draft.
 */
export const previewHandler: PayloadHandler = async (req) => {
  if (!req.user || req.user.collection !== req.payload.config.admin.user) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const path = req.searchParams.get('path')
  if (!path || !isSafeRedirectPath(path)) {
    return Response.json({ error: 'Invalid path' }, { status: 400 })
  }
  const locale = req.searchParams.get('locale') || undefined

  // Imported lazily so the plugin can load outside a Next.js request (e.g. the Payload CLI).
  const { draftMode } = await import('next/headers')
  ;(await draftMode()).enable()

  return new Response(null, {
    headers: { 'Cache-Control': 'no-store', Location: withLocale(path, locale) },
    status: 307,
  })
}

export const previewEndpoint: Endpoint = {
  handler: previewHandler,
  method: 'get',
  path: PREVIEW_ENDPOINT_PATH,
}
