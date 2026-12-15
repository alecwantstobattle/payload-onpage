import { RenderBlocks as OnpageRenderBlocks } from 'payload-onpage/react'
import React from 'react'

import type { FormBlock as FormBlockProps, Page } from '@/payload-types'

import { ArchiveBlock } from '@/blocks/ArchiveBlock/Component'
import { CallToActionBlock } from '@/blocks/CallToAction/Component'
import { ColumnsBlock } from '@/blocks/Columns/Component'
import { ContentBlock } from '@/blocks/Content/Component'
import { FormBlock } from '@/blocks/Form/Component'
import { MediaBlock } from '@/blocks/MediaBlock/Component'

const blockComponents = {
  archive: ArchiveBlock,
  columns: ColumnsBlock,
  content: ContentBlock,
  cta: CallToActionBlock,
  // The template types FormBlock's props by hand (form-builder's types), not from payload-types.
  formBlock: FormBlock as unknown as React.FC<FormBlockProps>,
  mediaBlock: MediaBlock,
}

/** The page layout, rendered through payload-onpage so every Block can be edited on the Canvas. */
export const RenderBlocks: React.FC<{
  blocks: Page['layout']
}> = ({ blocks }) => (
  <OnpageRenderBlocks
    blockClassName="my-16"
    blockProps={{ disableInnerContainer: true }}
    blocks={blocks}
    components={blockComponents}
    path="layout"
  />
)
