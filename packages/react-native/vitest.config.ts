import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { 'react-native': fileURLToPath(new URL('./test/react-native.tsx', import.meta.url)) } },
  test: {
    globals: true,
    include: ['test/**/*.test.{ts,tsx}'],
  },
});
