import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import { DEMO_TEST_RATE_LIMIT } from '../../playwright.demo.config'
import config from '../../src/payload.config.js'

/**
 * The public demo sandbox, run against a dev server with DEMO_MODE=true
 * (`pnpm test:e2e:demo`, see playwright.demo.config.ts).
 */
const DEMO_USER_EMAIL = 'demo@example.com'

test.describe.configure({ mode: 'serial' })

test.describe('Demo sandbox', () => {
  const createdPageIds: Array<number | string> = []

  test.afterAll(async () => {
    if (!createdPageIds.length) return
    // This process runs without DEMO_MODE, so the Local API here isn't restricted.
    const payload = await getPayload({ config })
    await payload.delete({ collection: 'pages', where: { id: { in: createdPageIds } } })
  })

  test('a new visitor lands in the admin as the demo user, with no login form', async ({
    page,
  }) => {
    await page.goto('/admin')

    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.getByText('Welcome to the payload-onpage sandbox')).toBeVisible()
    await expect(page.locator('#field-email')).toHaveCount(0)

    const me = await (await page.request.get('/api/users/me')).json()
    expect(me.user?.email).toBe(DEMO_USER_EMAIL)
  })

  test('the login page sends the visitor straight to the dashboard', async ({ page }) => {
    await page.goto('/admin/login')
    await expect(page).toHaveURL(/\/admin$/)
    await expect(page.locator('#field-email')).toHaveCount(0)
  })

  test("the demo user can't reach users or settings", async ({ page }) => {
    await page.goto('/admin')
    const nav = page.locator('nav')
    await expect(nav.getByRole('link', { name: 'Pages', exact: true })).toBeVisible()
    for (const name of ['Users', 'Header', 'Footer', 'Redirects', 'Forms']) {
      await expect(nav.getByRole('link', { name, exact: true })).toHaveCount(0)
    }

    await page.goto('/admin/collections/users')
    await expect(page.locator('h1', { hasText: 'Users' })).toHaveCount(0)

    await page.goto('/admin/globals/header')
    await expect(page.locator('#field-navItems')).toHaveCount(0)

    const users = await (await page.request.get('/api/users')).json()
    expect(users.docs.map((user: { email: string }) => user.email)).toEqual([DEMO_USER_EMAIL])

    const header = await page.request.post('/api/globals/header', { data: { navItems: [] } })
    expect(header.status()).toBe(403)
  })

  test("the demo user can't upload media", async ({ page }) => {
    const upload = await page.request.post('/api/media', {
      multipart: {
        file: {
          name: 'pixel.png',
          mimeType: 'image/png',
          buffer: Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
            'base64',
          ),
        },
        _payload: JSON.stringify({ alt: 'Pixel' }),
      },
    })
    expect(upload.status()).toBe(403)

    await page.goto('/admin/collections/media')
    await expect(page.getByRole('link', { name: 'Create New' })).toHaveCount(0)
  })

  test('the demo user edits page drafts but can’t publish', async ({ page }) => {
    const published = await page.request.post('/api/pages', {
      data: { title: 'Sandbox publish attempt', slug: 'sandbox-publish', _status: 'published' },
    })
    expect(published.status()).toBe(403)

    const created = await page.request.post('/api/pages?draft=true', {
      data: { title: 'Sandbox draft', slug: 'sandbox-draft', _status: 'draft' },
    })
    expect(created.status()).toBe(201)
    const { doc } = await created.json()
    createdPageIds.push(doc.id)

    await page.goto(`/admin/collections/pages/${doc.id}`)
    await expect(page.locator('input[name="title"]')).toHaveValue('Sandbox draft')
    // Pages autosave drafts. Without publish permission Payload renders no Publish button.
    await expect(page.locator('#action-save')).toHaveCount(0)

    const deleted = await page.request.delete(`/api/pages/${doc.id}`)
    expect(deleted.status()).toBe(403)
  })

  test('the reset route refuses requests without the cron secret', async ({ request }) => {
    expect((await request.get('/next/demo-reset')).status()).toBe(401)
    const wrong = await request.get('/next/demo-reset', {
      headers: { authorization: 'Bearer not-the-secret' },
    })
    expect(wrong.status()).toBe(401)
  })

  test('excessive writes are rate limited', async ({ request }) => {
    const statuses: number[] = []
    for (let i = 0; i <= DEMO_TEST_RATE_LIMIT; i++) {
      statuses.push((await request.delete('/api/media/999999999')).status())
    }

    expect(statuses).toContain(429)
    expect(statuses.at(-1)).toBe(429)

    // Reads aren't limited.
    expect((await request.get('/api/pages?limit=1')).status()).toBe(200)
  })
})
