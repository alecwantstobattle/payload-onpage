import type { Config } from 'payload'
import { describe, expect, it } from 'vitest'

import { onpage } from './index'

describe('onpage', () => {
  it('returns the config unchanged while the plugin is a no-op', async () => {
    const config = { collections: [] } as unknown as Config
    expect(await onpage({ collections: ['pages'] })(config)).toBe(config)
  })
})
