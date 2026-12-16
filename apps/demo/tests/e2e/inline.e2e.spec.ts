import { expect, type FrameLocator, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

const serverURL = 'http://localhost:3000'
const slug = 'onpage-e2e-inline'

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
 * layout.0  cta      heading "Hello inline", body "First line"
 * layout.1  columns  [ content: heading "Nested heading" ]
 * layout.2  content  heading "Plain heading"
 */
const layout = [
  { blockType: 'cta' as const, body: 'First line', heading: 'Hello inline' },
  {
    blockType: 'columns' as const,
    columns: [
      {
        blocks: [
          { blockType: 'content' as const, columns: [{ heading: 'Nested heading', size: 'full' }] },
        ],
      },
    ],
  },
  { blockType: 'content' as const, columns: [{ heading: 'Plain heading', size: 'full' }] },
]

type SavedLayout = {
  body?: string
  columns?: { blocks?: SavedLayout; heading?: string }[]
  heading?: string
}[]

async function removeTestPage() {
  const payload = await getPayload({ config })
  await payload.delete({ collection: 'pages', where: { slug: { equals: slug } } })
}

test.describe.configure({ mode: 'serial' })

test.describe('Inline Fields', () => {
  let page: Page
  let pageId: number | string
  const warnings: string[] = []

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    page = await (await browser.newContext({ viewport: { height: 900, width: 1600 } })).newPage()
    // Console messages from the Canvas iframe arrive here too.
    page.on('console', (message) => {
      if (message.type() === 'warning') {
        warnings.push(message.text())
      }
    })
    await login({ page, user: testUser })
  })

  test.beforeEach(async () => {
    warnings.length = 0
    await removeTestPage()
    const payload = await getPayload({ config })
    const doc = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'lowImpact', richText: richText('Inline test hero') as never },
        layout: layout as never,
        slug,
        title: 'Onpage e2e inline',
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

  const canvas = (): FrameLocator => page.frameLocator('[data-onpage-canvas]')
  const pane = () => page.locator('[data-onpage-editor-pane]')
  const marker = (path: string) => canvas().locator(`[data-onpage-field="${path}"]`)
  /** The Form Column's input for a text or textarea field. */
  const input = (path: string) => page.locator(`#field-${path.replace(/\./g, '__')}`)
  const textOf = (path: string) => () => marker(path).evaluate((el) => el.textContent)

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

  /** Clicks a Field Marker and waits until it can be typed into. */
  async function startEditing(path: string) {
    await marker(path).click()
    await expect(marker(path)).toHaveAttribute('contenteditable', /plaintext-only|true/)
    await expect(marker(path)).toBeFocused()
  }

  async function expectSaved(read: (layout: SavedLayout) => unknown, expected: unknown) {
    await expect(async () => {
      const payload = await getPayload({ config })
      const doc = await payload.findByID({ collection: 'pages', depth: 0, draft: true, id: pageId })
      expect(read((doc.layout ?? []) as SavedLayout)).toEqual(expected)
    }).toPass({ timeout: 30_000 })
  }

  /** Counts the Canvas's server refreshes (Next.js RSC requests for the page, not prefetches). */
  function countRefreshes() {
    const counter = { count: 0 }
    page.on('request', (request) => {
      const headers = request.headers()
      if (
        request.url().includes(slug) &&
        headers['rsc'] === '1' &&
        !headers['next-router-prefetch']
      ) {
        counter.count++
      }
    })
    return counter
  }

  test('typing updates the Canvas and the Form Column, and is autosaved', async () => {
    await startEditing('layout.0.heading')
    await expect(pane()).toHaveAttribute('data-onpage-selection', 'layout.0')
    await page.keyboard.press('End')
    await page.keyboard.type(' there')

    await expect.poll(textOf('layout.0.heading')).toBe('Hello inline there')
    await expect(input('layout.0.heading')).toHaveValue('Hello inline there')
    await expectSaved((saved) => saved[0]?.heading, 'Hello inline there')

    // Survives a full reload.
    await openEditorPane()
    await expect.poll(textOf('layout.0.heading'), { timeout: 30_000 }).toBe('Hello inline there')
  })

  test('holds refreshes while typing, without moving the caret or losing text', async () => {
    const refreshes = countRefreshes()
    await startEditing('layout.0.heading')
    await page.keyboard.press('Home')
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight')
    }
    await page.keyboard.type('A')
    // Autosave has run, so the Editor Pane has asked for a refresh...
    await expectSaved((saved) => saved[0]?.heading, 'HelloA inline')
    await page.waitForTimeout(1_500)
    // ...which waits while the field has focus.
    expect(refreshes.count).toBe(0)

    await page.keyboard.type('B')
    await expect.poll(textOf('layout.0.heading')).toBe('HelloAB inline')

    // Leaving the field applies the held refresh, and the text stays put.
    await page.keyboard.press('Escape')
    await expect(marker('layout.0.heading')).not.toHaveAttribute('contenteditable')
    await expect.poll(() => refreshes.count, { timeout: 30_000 }).toBeGreaterThan(0)
    await expectSaved((saved) => saved[0]?.heading, 'HelloAB inline')
    await expect.poll(textOf('layout.0.heading')).toBe('HelloAB inline')
    // The Selection is restored by Path after the refresh.
    await expect(
      canvas().locator('onpage-overlay [data-onpage-outline="selected"]'),
    ).toHaveAttribute('data-onpage-path', 'layout.0')
  })

  test('a textarea takes line breaks; Enter ends a single-line field', async () => {
    await startEditing('layout.0.body')
    await page.keyboard.press('End')
    await page.keyboard.press('Enter')
    await page.keyboard.type('Second line')
    await expect.poll(textOf('layout.0.body')).toBe('First line\nSecond line')
    await expectSaved((saved) => saved[0]?.body, 'First line\nSecond line')

    await startEditing('layout.0.heading')
    await page.keyboard.press('Enter')
    await expect(marker('layout.0.heading')).not.toHaveAttribute('contenteditable')
    await expect.poll(textOf('layout.0.heading')).toBe('Hello inline')
  })

  test('works inside a nested Block', async () => {
    const path = 'layout.1.columns.0.blocks.0.columns.0.heading'
    await startEditing(path)
    await expect(pane()).toHaveAttribute('data-onpage-selection', 'layout.1.columns.0.blocks.0')
    await page.keyboard.press('End')
    await page.keyboard.type('!')
    await expect.poll(textOf(path)).toBe('Nested heading!')
    await expect(input(path)).toHaveValue('Nested heading!')
    await expectSaved(
      (saved) => saved[1]?.columns?.[0]?.blocks?.[0]?.columns?.[0]?.heading,
      'Nested heading!',
    )
  })

  test('a marker that doesn’t show its value falls back to the Form Column, with a warning', async () => {
    const path = 'layout.2.columns.0.heading'
    // As if the component truncated the value.
    await marker(path).evaluate((el) => {
      el.firstChild!.nodeValue = 'Plain hea…'
    })
    await marker(path).click()

    await expect(input(path)).toBeFocused()
    await expect(input(path)).toHaveValue('Plain heading')
    await expect(marker(path)).not.toHaveAttribute('contenteditable')
    await expect
      .poll(() => warnings.some((w) => w.includes(`Field Marker for "${path}"`)))
      .toBe(true)
  })
})
