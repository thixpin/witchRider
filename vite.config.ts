import { defineConfig } from 'vite';

export default defineConfig(({ mode }) => ({
  build: { target: 'es2022', sourcemap: mode === 'e2e' },
  define: { __E2E__: JSON.stringify(mode === 'e2e') },
  worker: { format: 'es' },
}));
