import { defineConfig, type Options } from 'tsup'

const shared: Options = {
  format: ['esm'],
  dts: true,
  sourcemap: true,
  target: 'es2022',
  external: [/^payload(\/|$)/, /^@payloadcms\//, /^react(\/|$)/, /^react-dom(\/|$)/, /^next(\/|$)/],
}

export default defineConfig([
  {
    ...shared,
    entry: {
      index: 'src/index.ts',
      'react/index': 'src/react/index.ts',
    },
  },
  {
    ...shared,
    entry: { 'client/index': 'src/client/index.ts' },
    // Admin components load through Payload's import map and must be client components.
    banner: { js: "'use client'" },
  },
])
