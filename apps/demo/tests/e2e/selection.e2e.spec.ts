import { expect, type FrameLocator, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

const serverURL = 'http://localhost:3000'
const slug = 'onpage-e2e-selection'
const heroText = 'Selection test hero'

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
 * layout.0          content  "Top block"
 * layout.1          columns  [ "Left nested" ] [ "Right nested A", "Right nested B" ]
 * layout.2 … 6      content  "Filler 2" … "Filler 6", so the Canvas scrolls
 */
const layout = [
  content('Top block'),
  {
    blockType: 'columns' as const,
    columns: [
      { blocks: [content('Left nested')] },
      { blocks: [content('Right nested A'), content('Right nested B')] },
    ],
  },
  ...[2, 3, 4, 5, 6].map((n) => content(`Filler ${n}`)),
]

async function removeTestPage() {
  const payload = await getPayload({ config })
  await payload.delete({ collection: 'pages', where: { slug: { equals: slug } } })
}

test.describe.configure({ mode: 'serial' })

test.describe('Selection', () => {
  let page: Page
  let pageId: number | string

  test.beforeAll(async ({ browser }) => {
    await seedTestUser()
    await removeTestPage()
    const payload = await getPayload({ config })
    const doc = await payload.create({
      collection: 'pages',
      data: {
        _status: 'draft',
        hero: { type: 'lowImpact', richText: richText(heroText) as never },
        layout: layout as never,
        slug,
        title: 'Onpage e2e selection',
      },
      draft: true,
    })
    pageId = doc.id

    page = await (await browser.newContext({ viewport: { height: 900, width: 1600 } })).newPage()
    await login({ page, user: testUser })
  })

  test.afterAll(async () => {
    await removeTestPage()
    await cleanupTestUser()
  })

  const canvas = (): FrameLocator => page.frameLocator('[data-onpage-canvas]')
  const pane = () => page.locator('[data-onpage-editor-pane]')
  const outline = () => canvas().locator('onpage-overlay [data-onpage-outline="selected"]')
  /** A Block's row in the Form Column, by Path. */
  const row = (path: string) => {
    const [, field, index] = /^(.+)\.(\d+)$/.exec(path)!
    return page.locator(`#${field!.split('.').join('-')}-row-${index}`)
  }
  const collapsible = (path: string) => row(path).locator('> .collapsible')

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

  /** Clicks a Block on the Canvas by text it shows. */
  async function clickOnCanvas(text: string) {
    const target = canvas().getByText(text, { exact: true })
    await target.scrollIntoViewIfNeeded()
    await target.click()
  }

  async function expectOutlineAround(path: string) {
    await expect(outline()).toHaveAttribute('data-onpage-path', path)
    await expect(outline()).toBeVisible()
    const block = canvas().locator(`[data-onpage-block="${path}"]`)
    await expect(async () => {
      const [a, b] = await Promise.all([outline().boundingBox(), block.boundingBox()])
      expect(a && b).toBeTruthy()
      for (const key of ['x', 'y', 'width', 'height'] as const) {
        expect(Math.abs(a![key] - b![key])).toBeLessThan(2)
      }
    }).toPass({ timeout: 5_000 })
  }

  test('the layout renders through <RenderBlocks> with Block and Drop Zone markers', async () => {
    await openEditorPane()
    await expect(canvas().locator('[data-onpage-drop-zone="layout"]')).toHaveAttribute(
      'data-onpage-allowed',
      /\bcolumns\b/,
    )
    await expect(canvas().locator('[data-onpage-block="layout.1"]')).toHaveAttribute(
      'data-onpage-block-type',
      'columns',
    )
    await expect(
      canvas().locator('[data-onpage-drop-zone="layout.1.columns.1.blocks"]'),
    ).toBeAttached()
    await expect(
      canvas().locator('[data-onpage-block="layout.1.columns.1.blocks.1"]'),
    ).toContainText('Right nested B')
  })

  test('clicking a top-level Block selects it and reveals it in the Form Column', async () => {
    await openEditorPane()
    await clickOnCanvas('Filler 4')

    await expect(pane()).toHaveAttribute('data-onpage-selection', 'layout.4')
    await expectOutlineAround('layout.4')
    await expect(collapsible('layout.4')).not.toHaveClass(/collapsible--collapsed/)
    await expect(collapsible('layout.3')).toHaveClass(/collapsible--collapsed/)
    await expect(collapsible('layout.0')).toHaveClass(/collapsible--collapsed/)
    await expect(row('layout.4')).toBeInViewport()
  })

  test('clicking a nested Block selects it and reveals it inside its parents', async () => {
    await openEditorPane()
    await clickOnCanvas('Right nested B')

    const path = 'layout.1.columns.1.blocks.1'
    await expect(pane()).toHaveAttribute('data-onpage-selection', path)
    await expectOutlineAround(path)
    await expect(collapsible('layout.1')).not.toHaveClass(/collapsible--collapsed/)
    await expect(collapsible(path)).not.toHaveClass(/collapsible--collapsed/)
    await expect(collapsible('layout.1.columns.1.blocks.0')).toHaveClass(/collapsible--collapsed/)
    await expect(row(path)).toBeInViewport()
  })

  test('expanding a Block row in the Form Column highlights it on the Canvas', async () => {
    await openEditorPane()
    await clickOnCanvas('Top block')
    await expectOutlineAround('layout.0')

    // layout.6 was collapsed when layout.0 was selected; expanding it selects it.
    await expect(collapsible('layout.6')).toHaveClass(/collapsible--collapsed/)
    // Payload lays the block-name input over the toggle, so dispatch the click to the toggle
    // itself; it bubbles through the row exactly as a click on the header does.
    await row('layout.6').locator('.collapsible__toggle').first().dispatchEvent('click')
    await expect(collapsible('layout.6')).not.toHaveClass(/collapsible--collapsed/)

    await expect(pane()).toHaveAttribute('data-onpage-selection', 'layout.6')
    await expectOutlineAround('layout.6')
    await expect(canvas().locator('[data-onpage-block="layout.6"]')).toBeInViewport()
  })

  test('the Selection and scroll position survive a Canvas refresh', async () => {
    await openEditorPane()
    await clickOnCanvas('Filler 5')
    await expectOutlineAround('layout.5')
    const frame = page.frames().find((f) => f.url().includes(slug))!
    const scrollY = await frame.evaluate(() => window.scrollY)
    expect(scrollY).toBeGreaterThan(0)

    // Editing the selected Block in the Form Column (now revealed there) autosaves, and the
    // Canvas refreshes from the server.
    const suffix = ` refreshed ${Date.now()}`
    // The template's Content block keeps its text in an array whose rows start collapsed.
    await page
      .locator('#layout-5-columns-row-0 .collapsible__toggle')
      .first()
      .dispatchEvent('click')
    const editor = row('layout.5')
      .locator('.rich-text-lexical [contenteditable="true"]')
      .filter({ hasText: 'Filler 5' })
      .first()
    await editor.click()
    await page.keyboard.press('Control+End')
    await page.keyboard.type(suffix)
    await expect(canvas().getByText(suffix.trim(), { exact: false })).toBeAttached({
      timeout: 60_000,
    })

    await expectOutlineAround('layout.5')
    expect(Math.abs((await frame.evaluate(() => window.scrollY)) - scrollY)).toBeLessThan(2)
  })

  test('site CSS and Overlay CSS do not leak into each other', async () => {
    await openEditorPane()
    await clickOnCanvas('Top block')
    await expectOutlineAround('layout.0')

    const frame = page.frames().find((f) => f.url().includes(slug))!
    const styles = await frame.evaluate(() => {
      // Hostile site CSS aimed at everything, plus a site element using the Overlay's class names.
      const style = document.createElement('style')
      style.textContent =
        '* { outline: 9px solid red !important; font-size: 40px !important; color: red !important; }'
      document.head.append(style)
      const probe = document.createElement('div')
      probe.className = 'outline label'
      probe.textContent = 'probe'
      document.body.append(probe)

      const host = document.querySelector('onpage-overlay')!
      const root = host.shadowRoot!
      const box = getComputedStyle(root.querySelector('[data-onpage-outline="selected"]')!)
      const label = getComputedStyle(root.querySelector('.label')!)
      const probeStyle = getComputedStyle(probe)
      const result = {
        boxOutlineWidth: box.outlineWidth,
        hostOutlineStyle: getComputedStyle(host).outlineStyle,
        labelColor: label.color,
        labelFontSize: label.fontSize,
        probeBackground: probeStyle.backgroundColor,
        probePosition: probeStyle.position,
      }
      style.remove()
      probe.remove()
      return result
    })

    expect(styles.hostOutlineStyle).toBe('none')
    expect(styles.boxOutlineWidth).toBe('2px')
    expect(styles.labelFontSize).toBe('11px')
    expect(styles.labelColor).toBe('rgb(255, 255, 255)')
    // The Overlay's .outline / .label rules stay inside its shadow root.
    expect(styles.probePosition).toBe('static')
    expect(styles.probeBackground).toBe('rgba(0, 0, 0, 0)')
  })
})
