import { type BlockRenderProps, field } from 'payload-onpage/react'
import React from 'react'

import type { CallToActionBlock as CTABlockProps } from '@/payload-types'

import RichText from '@/components/RichText'
import { CMSLink } from '@/components/Link'

export const CallToActionBlock: React.FC<CTABlockProps & Partial<BlockRenderProps>> = ({
  blockPath,
  body,
  heading,
  links,
  richText,
}) => {
  return (
    <div className="container">
      <div className="bg-card rounded border-border border p-4 flex flex-col gap-8 md:flex-row md:justify-between md:items-center">
        <div className="max-w-[48rem] flex flex-col gap-4">
          {/* field() marks the text as an Inline Field: editors type into it on the Canvas. */}
          {heading && (
            <h3 className="text-2xl font-semibold" {...field(blockPath, 'heading')}>
              {heading}
            </h3>
          )}
          {body && (
            <p className="whitespace-pre-wrap" {...field(blockPath, 'body')}>
              {body}
            </p>
          )}
          {richText && <RichText className="mb-0" data={richText} enableGutter={false} />}
        </div>
        <div className="flex flex-col gap-8">
          {(links || []).map(({ link }, i) => {
            return <CMSLink key={i} size="lg" {...link} />
          })}
        </div>
      </div>
    </div>
  )
}
