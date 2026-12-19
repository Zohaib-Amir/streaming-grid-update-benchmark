import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2000 }, // AllCommunityModule is one ~1.5 MB chunk
  test: { include: ['src/**/*.test.ts'] },
});
