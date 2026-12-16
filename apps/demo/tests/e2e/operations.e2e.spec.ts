import { expect, type FrameLocator, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

const serverURL = 'http://localhost:3000'
const slug = 'onpage-e2e-operations'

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
 * layout.1  columns  [ "Inside A", "Inside B" ]
 * layout.2  content  "Omega"
 */
const layout = [
  content('Alpha'),
  {
    blockType: 'columns' as const,
    columns: [{ blocks: [content('Inside A'), content('Inside B')] }],
  },
  content('Omega'),
]

type Saved = { blockType: string; columns?: { blocks?: Saved[]; richText?: unknown }[] }

/** The saved layout as text: content Blocks by their text, Columns as a list of their Blocks. */
function outline(blocks: Saved[]): unknown[] {
  return blocks.map((block) =>
    block.blockType === 'columns'
      ? outline(block.columns?.[0]?.blocks ?? [])
      : JSON.stringify(block.columns?.[0]?.richText).match(/"text":"([^"]*)"/)?.[1],
  )
}

async function removeTestPage() {
  const payload = await getPayload({ config })
  await payload.delete({ collection: 'pages', where: { slug: { equals: slug } } })
}

test.describe.configure({ mode: 'serial' })

test.describe('Block operations', () => {
  let page: Page
  let pageId: number | string

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await (await browser.newContext({ viewport: { height: 900, width: 1600 } })).newPage()
    await login({ page, user: testUser })
  })

  // Each test starts from the same layout.
  test.beforeEach(async () => {
    await removeTestPage()
    const payload = await getPayload({ config })
    const doc = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'lowImpact', richText: richText('Operations test hero') as never },
        layout: layout as never,
        slug,
        title: 'Onpage e2e operations',
      },
      draft: true,
    })
    pageId = doc.id
    await openEditorPane()
  })

  test.afterAll(async () => {
    await removeTestPage()
    await cleanupTestUser()
  })

  const nested = 'layout.1.columns.0.blocks'
  const canvas = (): FrameLocator => page.frameLocator('[data-onpage-canvas]')
  const pane = () => page.locator('[data-onpage-editor-pane]')
  const zoneBlocks = (zone: string) =>
    canvas().locator(`[data-onpage-drop-zone="${zone}"] > [data-onpage-block]`)
  const toolbar = (op: string) =>
    canvas().locator(`onpage-overlay [data-onpage-toolbar] [data-onpage-operation="${op}"]`)
  const selectedOutline = () => canvas().locator('onpage-overlay [data-onpage-outline="selected"]')
  const formRow = (zone: string, index: number) =>
    page.locator(`#${zone.split('.').join('-')}-row-${index} > .collapsible`)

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

  async function select(text: string, path: string) {
    await canvas().getByText(text, { exact: true }).click()
    await expect(pane()).toHaveAttribute('data-onpage-selection', path)
    await expect(toolbar('delete')).toBeVisible()
  }

  async function expectSaved(expected: unknown[]) {
    await expect(async () => {
      const payload = await getPayload({ config })
      const doc = await payload.findByID({ collection: 'pages', depth: 0, draft: true, id: pageId })
      expect(outline((doc.layout ?? []) as Saved[])).toEqual(expected)
    }).toPass({ timeout: 30_000 })
  }

  /** The Selection is on `path` on both sides, with its Form Column row expanded. */
  async function expectSelected(path: string) {
    const [zone, index] = [path.slice(0, path.lastIndexOf('.')), Number(path.split('.').at(-1))]
    await expect(pane()).toHaveAttribute('data-onpage-selection', path)
    await expect(selectedOutline()).toHaveAttribute('data-onpage-path', path)
    await expect(formRow(zone, index)).not.toHaveClass(/collapsible--collapsed/)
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

  test('moves a top-level Block, with moves disabled at the edges of its Drop Zone', async () => {
    await select('Omega', 'layout.2')
    await expect(toolbar('move-down')).toBeDisabled()
    await select('Alpha', 'layout.0')
    await expect(toolbar('move-up')).toBeDisabled()
    await expect(toolbar('move-down')).toBeEnabled()

    await toolbar('move-down').click()
    await expectSelected('layout.1')
    // The refreshed Canvas renders Alpha in its new place.
    await expect(zoneBlocks('layout').nth(1)).toContainText('Alpha', { timeout: 60_000 })
    await expect(zoneBlocks('layout').nth(0)).toHaveAttribute('data-onpage-block-type', 'columns')
    await expect(toolbar('move-up')).toBeEnabled()
    await expectSaved([['Inside A', 'Inside B'], 'Alpha', 'Omega'])
  })

  test('moves a nested Block', async () => {
    await select('Inside B', `${nested}.1`)
    await expect(toolbar('move-down')).toBeDisabled()

    await toolbar('move-up').click()
    await expectSelected(`${nested}.0`)
    await expect(zoneBlocks(nested).nth(0)).toContainText('Inside B', { timeout: 60_000 })
    await expectSaved(['Alpha', ['Inside B', 'Inside A'], 'Omega'])
  })

  test('duplicates a top-level Block behind a Placeholder', async () => {
    await select('Omega', 'layout.2')
    const placeholderSeen = await watchForPlaceholder()

    await toolbar('duplicate').click()
    await expect.poll(placeholderSeen).toBe('Content')
    await expectSelected('layout.3')
    await expect(zoneBlocks('layout')).toHaveCount(4, { timeout: 60_000 })
    await expect(canvas().locator('onpage-placeholder')).toHaveCount(0)
    await expect(zoneBlocks('layout').nth(3)).toContainText('Omega')
    await expectSaved(['Alpha', ['Inside A', 'Inside B'], 'Omega', 'Omega'])
  })

  test('duplicates a nested Block', async () => {
    await select('Inside A', `${nested}.0`)
    const placeholderSeen = await watchForPlaceholder()

    await toolbar('duplicate').click()
    await expect.poll(placeholderSeen).toBe('Content')
    await expectSelected(`${nested}.1`)
    await expect(zoneBlocks(nested)).toHaveCount(3, { timeout: 60_000 })
    await expect(canvas().locator('onpage-placeholder')).toHaveCount(0)
    await expectSaved(['Alpha', ['Inside A', 'Inside A', 'Inside B'], 'Omega'])
  })

  test('deletes a top-level Block and clears the Selection', async () => {
    await select('Alpha', 'layout.0')

    await toolbar('delete').click()
    await expect(pane()).not.toHaveAttribute('data-onpage-selection')
    await expect(selectedOutline()).toBeHidden()
    // The Form Column drops the row without a reload.
    await expect(formRow('layout', 2)).toHaveCount(0)
    await expect(zoneBlocks('layout')).toHaveCount(2, { timeout: 60_000 })
    await expect(canvas().getByText('Alpha', { exact: true })).toHaveCount(0)
    await expectSaved([['Inside A', 'Inside B'], 'Omega'])
  })

  test('deletes a nested Block', async () => {
    await select('Inside A', `${nested}.0`)

    await toolbar('delete').click()
    await expect(pane()).not.toHaveAttribute('data-onpage-selection')
    await expect(zoneBlocks(nested)).toHaveCount(1, { timeout: 60_000 })
    await expect(zoneBlocks(nested).nth(0)).toContainText('Inside B')
    await expectSaved(['Alpha', ['Inside B'], 'Omega'])
  })
})
