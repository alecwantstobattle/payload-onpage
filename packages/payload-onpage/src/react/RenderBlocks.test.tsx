// @vitest-environment happy-dom
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { closestBlock, findBlock } from '../markers'
import { type BlockRenderProps, RenderBlocks } from './RenderBlocks'

type Text = { blockType: 'text'; id?: string; text: string }
type Columns = { blockType: 'columns'; columns: { blocks: Text[] }[]; id?: string }

const TextBlock = ({ text }: Text & BlockRenderProps) => <p>{text}</p>

const ColumnsBlock = ({ blockPath, columns }: BlockRenderProps & Columns) => (
  <section>
    {columns.map((column, i) => (
      <RenderBlocks
        blocks={column.blocks}
        components={{ text: TextBlock }}
        key={i}
        path={`${blockPath}.columns.${i}.blocks`}
      />
    ))}
  </section>
)

function render(blocks: (Columns | Text)[]) {
  document.body.innerHTML = renderToStaticMarkup(
    <RenderBlocks
      blockClassName="my-16"
      blocks={blocks}
      components={{ columns: ColumnsBlock, text: TextBlock }}
      path="layout"
    />,
  )
  return document.body
}

describe('<RenderBlocks>', () => {
  it('marks each Block with its Path and type, and the field as a Drop Zone', () => {
    const body = render([
      { blockType: 'text', text: 'One' },
      { blockType: 'text', text: 'Two' },
    ])
    const zone = body.querySelector('[data-onpage-drop-zone]')!
    expect(zone.getAttribute('data-onpage-drop-zone')).toBe('layout')
    expect(zone.getAttribute('data-onpage-allowed')).toBe('columns text')
    const blocks = [...body.querySelectorAll('[data-onpage-block]')]
    expect(blocks.map((b) => b.getAttribute('data-onpage-block'))).toEqual(['layout.0', 'layout.1'])
    expect(blocks[1]!.getAttribute('data-onpage-block-type')).toBe('text')
    expect(blocks[1]!.className).toBe('my-16')
    expect(blocks[1]!.textContent).toBe('Two')
  })

  it('gives nested Blocks full Paths, and a Drop Zone per column', () => {
    const body = render([
      { blockType: 'text', text: 'Intro' },
      {
        blockType: 'columns',
        columns: [
          { blocks: [{ blockType: 'text', text: 'Left' }] },
          {
            blocks: [
              { blockType: 'text', text: 'Right 1' },
              { blockType: 'text', text: 'Right 2' },
            ],
          },
        ],
      },
    ])
    expect(
      [...body.querySelectorAll('[data-onpage-drop-zone]')].map((z) =>
        z.getAttribute('data-onpage-drop-zone'),
      ),
    ).toEqual(['layout', 'layout.1.columns.0.blocks', 'layout.1.columns.1.blocks'])
    expect(findBlock(body, 'layout.1.columns.1.blocks.1')?.textContent).toBe('Right 2')
  })

  it('lets a click inside a nested Block resolve to that Block, not its parent', () => {
    const body = render([
      { blockType: 'columns', columns: [{ blocks: [{ blockType: 'text', text: 'Deep' }] }] },
    ])
    const paragraph = [...body.querySelectorAll('p')].find((p) => p.textContent === 'Deep')!
    expect(closestBlock(paragraph)?.getAttribute('data-onpage-block')).toBe(
      'layout.0.columns.0.blocks.0',
    )
    expect(closestBlock(paragraph.firstChild)?.getAttribute('data-onpage-block')).toBe(
      'layout.0.columns.0.blocks.0',
    )
    expect(closestBlock(body)).toBeNull()
  })

  it('skips block types without a component, and honours allowedBlocks', () => {
    const input: Text[] = [
      { blockType: 'mystery' } as unknown as Text,
      { blockType: 'text', text: 'Kept' },
    ]
    document.body.innerHTML = renderToStaticMarkup(
      <RenderBlocks
        allowedBlocks={['text']}
        blocks={input}
        components={{ text: TextBlock }}
        path="layout"
      />,
    )
    const blocks = [...document.querySelectorAll('[data-onpage-block]')]
    expect(blocks.map((b) => b.getAttribute('data-onpage-block'))).toEqual(['layout.1'])
    expect(
      document.querySelector('[data-onpage-drop-zone]')!.getAttribute('data-onpage-allowed'),
    ).toBe('text')
  })

  it('renders an empty Drop Zone for an empty field', () => {
    const body = render([])
    expect(body.querySelector('[data-onpage-drop-zone="layout"]')?.children).toHaveLength(0)
  })
})
