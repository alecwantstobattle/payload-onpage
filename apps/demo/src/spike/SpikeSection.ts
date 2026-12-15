import type { Block } from 'payload'

import { CallToAction } from '../blocks/CallToAction/config'
import { Content } from '../blocks/Content/config'

/** SPIKE for #2 — a block holding a nested blocks field, to test row ops one level down. */
export const SpikeSection: Block = {
  slug: 'spikeSection',
  interfaceName: 'SpikeSectionBlock',
  fields: [
    { name: 'heading', type: 'text' },
    { name: 'children', type: 'blocks', blocks: [Content, CallToAction] },
  ],
}
