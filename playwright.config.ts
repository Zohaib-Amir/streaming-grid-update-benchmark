import { defineConfig } from '@playwright/test';

// Tests run against the production build, like the benchmark.
export default defineConfig({
  testDir: 'e2e',
  workers: 1,
  use: { baseURL: 'http://localhost:4175', viewport: { width: 1280, height: 800 } },
  webServer: {
    command: 'npx vite build && npx vite preview --port 4175 --strictPort',
    url: 'http://localhost:4175',
    reuseExistingServer: false,
  },
});
