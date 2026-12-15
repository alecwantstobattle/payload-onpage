import { type BlockRenderProps, RenderBlocks } from 'payload-onpage/react'
import React from 'react'

import type { ColumnsBlock as ColumnsBlockProps } from '@/payload-types'

import { CallToActionBlock } from '@/blocks/CallToAction/Component'
import { ContentBlock } from '@/blocks/Content/Component'
import { MediaBlock } from '@/blocks/MediaBlock/Component'

const gridColumns = {
  1: 'md:grid-cols-1',
  2: 'md:grid-cols-2',
  3: 'md:grid-cols-3',
  4: 'md:grid-cols-4',
} as const

export const ColumnsBlock: React.FC<ColumnsBlockProps & BlockRenderProps> = ({
  blockPath,
  columns,
}) => {
  const count = Math.min(Math.max(columns?.length ?? 1, 1), 4) as keyof typeof gridColumns

  return (
    <div className="container">
      <div className={`grid grid-cols-1 gap-8 ${gridColumns[count]}`}>
        {columns?.map((column, index) => (
          <RenderBlocks
            blockClassName="mb-8 last:mb-0"
            blockProps={{ disableInnerContainer: true }}
            blocks={column.blocks}
            className="min-w-0"
            components={{ content: ContentBlock, cta: CallToActionBlock, mediaBlock: MediaBlock }}
            key={column.id ?? index}
            path={`${blockPath}.columns.${index}.blocks`}
          />
        ))}
      </div>
    </div>
  )
}
