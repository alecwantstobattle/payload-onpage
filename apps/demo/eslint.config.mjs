import nextCoreWebVitals from 'eslint-config-next/core-web-vitals'
import nextTypescript from 'eslint-config-next/typescript'

// The website template's own components (Header, Card, Theme) trip these React Compiler rules
// upstream; keep them visible as warnings rather than rewriting vendored template code.
// Applied inside the objects that register the react-hooks plugin, so the plugin resolves.
const relaxTemplateHookRules = (config) =>
  config.plugins?.['react-hooks']
    ? {
        ...config,
        rules: {
          ...config.rules,
          'react-hooks/refs': 'warn',
          'react-hooks/set-state-in-effect': 'warn',
        },
      }
    : config

// eslint-config-next 16 ships native flat configs, so they are spread directly
// (the template's FlatCompat wrapper crashes with this version).
const eslintConfig = [
  ...nextCoreWebVitals.map(relaxTemplateHookRules),
  ...nextTypescript,
  {
    rules: {
      '@typescript-eslint/ban-ts-comment': 'warn',
      '@typescript-eslint/no-empty-object-type': 'warn',
      '@typescript-eslint/no-explicit-any': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          args: 'after-used',
          ignoreRestSiblings: false,
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          destructuredArrayIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^(_|ignore)',
        },
      ],
    },
  },
  {
    ignores: [
      '.next/',
      'src/payload-types.ts',
      'src/payload-generated-schema.ts',
      'src/app/(payload)/admin/importMap.js',
    ],
  },
]

export default eslintConfig
