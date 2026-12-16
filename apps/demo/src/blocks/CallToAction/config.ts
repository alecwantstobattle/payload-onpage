import type { Block, Field } from 'payload'

import {
  FixedToolbarFeature,
  HeadingFeature,
  InlineToolbarFeature,
  lexicalEditor,
} from '@payloadcms/richtext-lexical'

import { linkGroup } from '../../fields/linkGroup'

const inlineFields: Field[] = [
  {
    name: 'heading',
    type: 'text',
    admin: {
      description: 'Shown above the rich text. Editable on the page. Required to publish.',
    },
    // Required and capped so the demo can show validation errors on the Canvas.
    maxLength: 80,
    required: true,
  },
  {
    name: 'body',
    type: 'textarea',
    admin: { description: 'Plain text, shown above the rich text. Editable on the page.' },
  },
]

export const CallToAction: Block = {
  slug: 'cta',
  interfaceName: 'CallToActionBlock',
  fields: [
    ...inlineFields,
    {
      name: 'richText',
      type: 'richText',
      editor: lexicalEditor({
        features: ({ rootFeatures }) => {
          return [
            ...rootFeatures,
            HeadingFeature({ enabledHeadingSizes: ['h1', 'h2', 'h3', 'h4'] }),
            FixedToolbarFeature(),
            InlineToolbarFeature(),
          ]
        },
      }),
      label: false,
    },
    linkGroup({
      appearances: ['default', 'outline'],
      overrides: {
        maxRows: 2,
      },
    }),
  ],
  labels: {
    plural: 'Calls to Action',
    singular: 'Call to Action',
  },
}
