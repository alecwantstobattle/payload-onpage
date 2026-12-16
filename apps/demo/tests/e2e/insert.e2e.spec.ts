import { expect, type FrameLocator, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

const serverURL = 'http://localhost:3000'
const slug = 'onpage-e2e-insert'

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

const content = (text: string) => ({
  blockType: 'content' as const,
  columns: [{ richText: richText(text) as never, size: 'full' as const }],
})

/**
 * layout.0  content  "Alpha"
 * layout.1  columns  [ "Inside" ] [ empty ]
 * layout.2  content  "Omega"
 */
const layout = [
  content('Alpha'),
  {
    blockType: 'columns' as const,
    columns: [{ blocks: [content('Inside')] }, { blocks: [] }],
  },
  content('Omega'),
]

async function removeTestPage() {
  const payload = await getPayload({ config })
  await payload.delete({ collection: 'pages', where: { slug: { equals: slug } } })
}

test.describe.configure({ mode: 'serial' })

test.describe('Inserting Blocks', () => {
  let page: Page
  let pageId: number | string

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await (await browser.newContext({ viewport: { height: 900, width: 1600 } })).newPage()
    await login({ page, user: testUser })
  })

  // Each test starts from the same three-Block layout.
  test.beforeEach(async () => {
    await removeTestPage()
    const payload = await getPayload({ config })
    const doc = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'lowImpact', richText: richText('Insert test hero') as never },
        layout: layout as never,
        slug,
        title: 'Onpage e2e insert',
      },
      draft: true,
    })
    pageId = doc.id
  })

  test.afterAll(async () => {
    await removeTestPage()
    await cleanupTestUser()
  })

  const canvas = (): FrameLocator => page.frameLocator('[data-onpage-canvas]')
  const pane = () => page.locator('[data-onpage-editor-pane]')
  const zoneBlocks = (zone: string) =>
    canvas().locator(`[data-onpage-drop-zone="${zone}"] > [data-onpage-block]`)
  const insertButton = (zone: string, index: number) =>
    canvas().locator(
      `onpage-overlay [data-onpage-insert][data-zone="${zone}"][data-index="${index}"]`,
    )
  const drawerBlocks = () => page.locator('.blocks-drawer__block:visible')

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

  /** Records whether a Placeholder ever appears in the Canvas, however briefly. */
  async function watchForPlaceholder() {
    const frame = page.frames().find((f) => f.url().includes(slug))!
    await frame.evaluate(() => {
      const w = window as unknown as { __onpagePlaceholder?: string }
      w.__onpagePlaceholder = undefined
      new MutationObserver(() => {
        const placeholder = document.querySelector<HTMLElement>('onpage-placeholder')
        if (placeholder && !w.__onpagePlaceholder) {
          w.__onpagePlaceholder = placeholder.dataset.onpageLabel
        }
      }).observe(document.body, { childList: true, subtree: true })
    })
    return () =>
      frame.evaluate(
        () => (window as unknown as { __onpagePlaceholder?: string }).__onpagePlaceholder,
      )
  }

  async function savedLayout() {
    const payload = await getPayload({ config })
    const doc = await payload.findByID({ collection: 'pages', depth: 0, draft: true, id: pageId })
    return doc.layout ?? []
  }

  async function chooseBlock(label: string) {
    await expect(drawerBlocks().first()).toBeVisible({ timeout: 10_000 })
    await drawerBlocks()
      .filter({ hasText: new RegExp(`^${label}$`) })
      .click()
  }

  for (const { anchor, index, name } of [
    { anchor: 'Alpha', index: 0, name: 'the top' },
    { anchor: 'Alpha', index: 1, name: 'the middle' },
    { anchor: 'Omega', index: 3, name: 'the end' },
  ]) {
    test(`inserts at ${name} of the layout`, async () => {
      await openEditorPane()
      await canvas().getByText(anchor, { exact: true }).hover()
      await insertButton('layout', index).click()

      // Payload's drawer offers the layout's block types, Columns included.
      await expect(drawerBlocks().filter({ hasText: /^Columns$/ })).toBeVisible({ timeout: 10_000 })
      const placeholderSeen = await watchForPlaceholder()
      await chooseBlock('Call to Action')

      await expect.poll(placeholderSeen).toBe('Call to Action')
      const path = `layout.${index}`
      await expect(pane()).toHaveAttribute('data-onpage-selection', path)

      // Autosave, then the refreshed Canvas renders the real Block in place of the Placeholder.
      await expect(zoneBlocks('layout')).toHaveCount(4, { timeout: 60_000 })
      await expect(canvas().locator('onpage-placeholder')).toHaveCount(0)
      await expect(zoneBlocks('layout').nth(index)).toHaveAttribute('data-onpage-block-type', 'cta')
      await expect(
        canvas().locator('onpage-overlay [data-onpage-outline="selected"]'),
      ).toHaveAttribute('data-onpage-path', path)
      await expect(page.locator(`#layout-row-${index} > .collapsible`)).not.toHaveClass(
        /collapsible--collapsed/,
      )
      await expect(async () => {
        const expected = ['content', 'columns', 'content']
        expected.splice(index, 0, 'cta')
        expect((await savedLayout()).map((b) => b.blockType)).toEqual(expected)
      }).toPass({ timeout: 30_000 })
    })
  }

  test('inserts into an empty column, offering only that column’s block types', async () => {
    await openEditorPane()
    const zone = 'layout.1.columns.1.blocks'
    await insertButton(zone, 0).click()

    await expect(drawerBlocks().first()).toBeVisible({ timeout: 10_000 })
    const offered = (await drawerBlocks().allInnerTexts()).map((t) => t.trim()).sort()
    expect(offered).toEqual(['Call to Action', 'Content', 'Media Block'])

    const placeholderSeen = await watchForPlaceholder()
    await chooseBlock('Content')
    await expect.poll(placeholderSeen).toBe('Content')
    await expect(pane()).toHaveAttribute('data-onpage-selection', `${zone}.0`)

    await expect(zoneBlocks(zone)).toHaveCount(1, { timeout: 60_000 })
    await expect(canvas().locator('onpage-placeholder')).toHaveCount(0)
    await expect(page.locator('#layout-1-columns-1-blocks-row-0 > .collapsible')).not.toHaveClass(
      /collapsible--collapsed/,
    )
    await expect(async () => {
      const columns = (await savedLayout())[1] as { columns?: { blocks?: unknown[] }[] }
      expect(columns.columns?.[1]?.blocks).toHaveLength(1)
    }).toPass({ timeout: 30_000 })
  })
})
