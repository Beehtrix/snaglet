import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/testSetup.ts'],
    // Console output prints only for tests that fail, so a passing run shows
    // its results. SNAGLET_TEST_LOGS=true prints it for every test.
    silent: process.env.SNAGLET_TEST_LOGS === 'true' ? false : 'passed-only',
  },
});
