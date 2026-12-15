import { expect, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

const serverURL = 'http://localhost:3000'
const slug = 'onpage-e2e-canvas'
const marker = 'Draft-only text for the onpage Canvas'
const spanishMarker = 'Texto en borrador para el Canvas'

const paragraph = (text: string) => ({
  root: {
    type: 'root',
    children: [
      {
        type: 'paragraph',
        children: [{ type: 'text', text, version: 1 }],
        version: 1,
      },
    ],
    direction: null,
    format: '',
    indent: 0,
    version: 1,
  },
})

async function removeTestPage() {
  const payload = await getPayload({ config })
  await payload.delete({ collection: 'pages', where: { slug: { equals: slug } } })
}

test.describe.configure({ mode: 'serial' })

test.describe('Editor Pane', () => {
  let page: Page
  let pageId: number | string

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    await removeTestPage()

    // A draft that was never published: only draft mode can render it.
    const payload = await getPayload({ config })
    const doc = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'lowImpact', richText: paragraph(marker) as never },
        layout: [],
        slug,
        title: 'Onpage e2e canvas',
      },
      draft: true,
    })
    pageId = doc.id

    // The same draft in Spanish, so the Canvas can be checked against the admin's locale.
    await payload.update({
      collection: 'pages',
      data: { hero: { type: 'lowImpact', richText: paragraph(spanishMarker) as never } },
      draft: true,
      id: pageId,
      locale: 'es',
    })

    page = await (await browser.newContext()).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await removeTestPage()
    await cleanupTestUser()
  })

  const canvas = () => page.frameLocator('[data-onpage-canvas]')

  /** Opens the document with the Editor Pane showing (Live Preview stays on once toggled). */
  async function openEditorPane(locale?: string) {
    await page.goto(
      `${serverURL}/admin/collections/pages/${pageId}${locale ? `?locale=${locale}` : ''}`,
    )
    const pane = page.locator('[data-onpage-editor-pane]')
    await expect(page.locator('input[name="title"]')).toBeVisible({ timeout: 60_000 })
    // A click before the admin hydrates does nothing, so retry until the pane shows. Live
    // Preview is remembered per user, so it may already be on.
    await expect(async () => {
      if (!(await pane.isVisible())) {
        await page.getByRole('button', { name: 'Live Preview' }).click()
      }
      await expect(pane).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 60_000 })
    return pane
  }

  test('toggling Live Preview shows the Canvas rendering the draft', async () => {
    const pane = await openEditorPane()
    await expect(canvas().getByText(marker)).toBeVisible({ timeout: 60_000 })

    // Viewport presets come from the plugin options in src/plugins/index.ts.
    await pane.getByRole('button', { name: 'Mobile' }).click()
    await expect(page.locator('[data-onpage-canvas]')).toHaveCSS('width', '375px')
    await pane.getByRole('button', { name: 'Laptop' }).click()
    await expect(page.locator('[data-onpage-canvas]')).toHaveCSS('width', '1280px')
  })

  test('autosaved changes in the Form Column appear on the Canvas', async () => {
    await openEditorPane()
    await expect(canvas().getByText(marker)).toBeVisible({ timeout: 60_000 })

    const suffix = ` edited ${Date.now()}`
    const editor = page
      .locator('.rich-text-lexical [contenteditable="true"]')
      .filter({ hasText: marker })
      .first()
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(suffix)

    await expect(canvas().getByText(suffix.trim())).toBeVisible({ timeout: 60_000 })
  })

  test('the Canvas follows the admin locale', async () => {
    await openEditorPane('es')
    await expect(page.locator('[data-onpage-canvas]')).toHaveAttribute('src', /locale=es/)
    await expect(canvas().getByText(spanishMarker)).toBeVisible({ timeout: 60_000 })

    await openEditorPane('en')
    await expect(page.locator('[data-onpage-canvas]')).toHaveAttribute('src', /locale=en/)
    await expect(canvas().getByText(marker)).toBeVisible({ timeout: 60_000 })
  })

  test('the preview endpoint refuses unauthenticated requests', async ({ request }) => {
    const res = await request.get(`${serverURL}/api/onpage/preview?path=%2F`, { maxRedirects: 0 })
    expect(res.status()).toBe(401)
  })
})
