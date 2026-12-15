import { defineConfig, type Options } from 'tsup'

const shared: Options = {
  format: ['esm'],
  dts: true,
  sourcemap: true,
  target: 'es2022',
  external: [
    /^payload(\/|$)/,
    /^payload-onpage(\/|$)/,
    /^@payloadcms\//,
    /^react(\/|$)/,
    /^react-dom(\/|$)/,
    /^next(\/|$)/,
  ],
}

export default defineConfig([
  {
    ...shared,
    entry: {
      index: 'src/index.ts',
      'react/index': 'src/react/index.ts',
      // Loaded by the Bridge with import() only inside the Canvas. It must not carry
      // 'use client': bundlers treat such modules as client components of every page that
      // renders the Bridge's loader, and would ship it to public visitors.
      'react/bridge-runtime': 'src/react/bridge-runtime.ts',
    },
  },
  {
    ...shared,
    entry: {
      'client/index': 'src/client/index.ts',
      'react/bridge': 'src/react/bridge.ts',
    },
    // Admin components and the Bridge's loader are client components.
    banner: { js: "'use client'" },
  },
])
