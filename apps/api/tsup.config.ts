import { defineConfig } from 'tsup'

// Bundel API jadi satu berkas ESM. Paket workspace @lensaflow/shared ditanam karena sumbernya TypeScript.
export default defineConfig({
  entry: ['src/index.ts'],
  format: ['esm'],
  target: 'node22',
  clean: true,
  noExternal: ['@lensaflow/shared'],
})
