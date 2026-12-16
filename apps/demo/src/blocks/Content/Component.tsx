import { cn } from '@/utilities/ui'
import { type BlockRenderProps, field } from 'payload-onpage/react'
import React from 'react'
import RichText from '@/components/RichText'

import type { ContentBlock as ContentBlockProps } from '@/payload-types'

import { CMSLink } from '../../components/Link'

export const ContentBlock: React.FC<ContentBlockProps & Partial<BlockRenderProps>> = (props) => {
  const { blockPath, columns } = props

  const colsSpanClasses = {
    full: '12',
    half: '6',
    oneThird: '4',
    twoThirds: '8',
  }

  return (
    <div className="container my-16">
      <div className="grid grid-cols-4 lg:grid-cols-12 gap-y-8 gap-x-16">
        {columns &&
          columns.length > 0 &&
          columns.map((col, index) => {
            const { body, enableLink, heading, link, richText, size } = col
            const columnPath = blockPath && `${blockPath}.columns.${index}`

            return (
              <div
                className={cn(`col-span-4 lg:col-span-${colsSpanClasses[size!]}`, {
                  'md:col-span-2': size !== 'full',
                })}
                key={index}
              >
                {heading && (
                  <h2 className="text-3xl font-semibold mb-4" {...field(columnPath, 'heading')}>
                    {heading}
                  </h2>
                )}
                {body && (
                  <p className="whitespace-pre-wrap mb-4" {...field(columnPath, 'body')}>
                    {body}
                  </p>
                )}
                {richText && <RichText data={richText} enableGutter={false} />}

                {enableLink && <CMSLink {...link} />}
              </div>
            )
          })}
      </div>
    </div>
  )
}
