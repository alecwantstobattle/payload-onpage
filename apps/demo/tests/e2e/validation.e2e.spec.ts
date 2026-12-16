import { expect, type FrameLocator, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

const serverURL = 'http://localhost:3000'
const slug = 'onpage-e2e-validation'

const richText = (text: string) => ({
  root: {
    type: 'root',
    children: [{ type: 'paragraph', children: [{ type: 'text', text, version: 1 }], version: 1 }],
    direction: null,
    format: '',
    indent: 0,
    version: 1,
  },
})

/**
 * The CTA heading is required and at most 80 characters, so this draft can't be published:
 *
 * layout.0  cta      heading missing                 → required
 * layout.1  columns  [ cta: heading 90 characters ]  → too long
 * layout.2  content  (valid)
 */
const layout = [
  { blockType: 'cta' as const, body: 'No heading here' },
  {
    blockType: 'columns' as const,
    columns: [{ blocks: [{ blockType: 'cta' as const, heading: 'L'.repeat(90) }] }],
  },
  { blockType: 'content' as const, columns: [{ heading: 'Valid heading', size: 'full' }] },
]

const nested = 'layout.1.columns.0.blocks.0'

async function removeTestPage() {
  const payload = await getPayload({ config })
  await payload.delete({ collection: 'pages', where: { slug: { equals: slug } } })
}

test.describe.configure({ mode: 'serial' })

test.describe('Validation errors on the Canvas', () => {
  let page: Page
  let pageId: number | string

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await (await browser.newContext({ viewport: { height: 900, width: 1600 } })).newPage()
    await login({ page, user: testUser })
  })

  test.beforeEach(async () => {
    await removeTestPage()
    const payload = await getPayload({ config })
    const doc = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'lowImpact', richText: richText('Validation test hero') as never },
        layout: layout as never,
        slug,
        title: 'Onpage e2e validation',
      },
      // Drafts aren't validated; publishing is.
      draft: true,
    })
    pageId = doc.id
    await openEditorPane()
  })

  test.afterAll(async () => {
    await removeTestPage()
    await cleanupTestUser()
  })

  const canvas = (): FrameLocator => page.frameLocator('[data-onpage-canvas]')
  const pane = () => page.locator('[data-onpage-editor-pane]')
  const block = (path: string) => canvas().locator(`[data-onpage-block="${path}"]`)
  const marker = (path: string) => canvas().locator(`[data-onpage-field="${path}"]`)
  const erroredBlock = (path: string) =>
    canvas().locator(`onpage-overlay [data-onpage-error-block][data-onpage-path="${path}"]`)
  const erroredField = (path: string) =>
    canvas().locator(`onpage-overlay [data-onpage-error-field][data-onpage-path="${path}"]`)
  const allErrors = () => canvas().locator('onpage-overlay [data-onpage-error-block]')
  const input = (path: string) => page.locator(`#field-${path.replace(/\./g, '__')}`)

  async function openEditorPane() {
    await page.goto(`${serverURL}/admin/collections/pages/${pageId}`)
    await expect(page.locator('input[name="title"]')).toBeVisible({ timeout: 60_000 })
    await expect(async () => {
      if (!(await pane().isVisible())) {
        await page.getByRole('button', { name: 'Live Preview' }).click()
      }
      await expect(pane()).toBeVisible({ timeout: 2_000 })
    }).toPass({ timeout: 60_000 })
    await expect(pane().locator('[data-onpage-bridge="connected"]')).toBeVisible({
      timeout: 60_000,
    })
  }

  async function publish() {
    await page.getByRole('button', { name: 'Publish changes' }).click()
  }

  test('a failed publish outlines each errored Block with its count', async () => {
    // Nothing shows before a save or publish is attempted.
    await expect(block('layout.0')).toBeVisible()
    await expect(allErrors()).toHaveCount(0)

    await publish()

    await expect(erroredBlock('layout.0')).toHaveText('1')
    // The nested Block holds its own error, not its parent.
    await expect(erroredBlock(nested)).toHaveText('1')
    await expect(erroredBlock('layout.1')).toHaveCount(0)
    await expect(erroredBlock('layout.2')).toHaveCount(0)
    // The too-long heading is on the page as an Inline Field, so it's highlighted too.
    await expect(erroredField(`${nested}.heading`)).toBeVisible()
  })

  test('clicking an errored Block shows its error in the Form Column', async () => {
    await publish()
    await expect(erroredBlock('layout.0')).toBeVisible()

    await block('layout.0').click({ position: { x: 20, y: 20 } })
    await expect(pane()).toHaveAttribute('data-onpage-selection', 'layout.0')
    const heading = page.locator('.field-type.text:has(#field-layout__0__heading)')
    await expect(heading).toBeVisible()
    await expect(heading).toHaveClass(/\berror\b/)
  })

  test('fixing the errors clears them, and the page publishes', async () => {
    await publish()
    await expect(erroredBlock('layout.0')).toBeVisible()
    await expect(erroredField(`${nested}.heading`)).toBeVisible()

    // Fix one in the Form Column. (Once the fix autosaves, Payload hides every error until the
    // next publish, and the Canvas follows; publishing again shows what's left.)
    await block('layout.0').click({ position: { x: 20, y: 20 } })
    await input('layout.0.heading').fill('Now with a heading')
    await expect(erroredBlock('layout.0')).toHaveCount(0)
    await publish()
    await expect(erroredBlock(nested)).toHaveText('1')
    await expect(erroredBlock('layout.0')).toHaveCount(0)

    // Fix the other by typing on the Canvas.
    await marker(`${nested}.heading`).click()
    await expect(marker(`${nested}.heading`)).toBeFocused()
    await page.keyboard.press('ControlOrMeta+a')
    await page.keyboard.type('Short heading')
    await expect(erroredField(`${nested}.heading`)).toHaveCount(0)
    await expect(allErrors()).toHaveCount(0)
    await page.keyboard.press('Escape')

    await publish()
    await expect(async () => {
      const payload = await getPayload({ config })
      const doc = await payload.findByID({ collection: 'pages', depth: 0, id: pageId })
      expect(doc._status).toBe('published')
    }).toPass({ timeout: 30_000 })
    await expect(allErrors()).toHaveCount(0)
  })
})
