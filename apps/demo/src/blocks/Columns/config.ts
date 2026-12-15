import type { Block } from 'payload'

import { CallToAction } from '../CallToAction/config'
import { Content } from '../Content/config'
import { MediaBlock } from '../MediaBlock/config'

/**
 * Side-by-side columns, each holding its own blocks field. It exists to prove the editor works on
 * nested Blocks: a Block inside a column has a Path like `layout.1.columns.0.blocks.2`.
 */
export const Columns: Block = {
  slug: 'columns',
  interfaceName: 'ColumnsBlock',
  labels: { plural: 'Columns', singular: 'Columns' },
  fields: [
    {
      name: 'columns',
      type: 'array',
      labels: { plural: 'Columns', singular: 'Column' },
      maxRows: 4,
      minRows: 1,
      fields: [
        {
          name: 'blocks',
          type: 'blocks',
          blocks: [Content, CallToAction, MediaBlock],
        },
      ],
    },
  ],
}
