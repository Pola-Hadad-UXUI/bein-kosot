// WebKit only: the target is Safari on iPad. Playwright 1.48.2 is the last release with WebKit on macOS 13.
const { defineConfig } = require('@playwright/test');

// PORT lets parallel worktrees run their own server without reusing another checkout's.
const port = Number(process.env.PORT || 8781);

module.exports = defineConfig({
  testDir: 'tests',
  timeout: 20000,
  use: {
    baseURL: `http://127.0.0.1:${port}/`,
    browserName: 'webkit',
    hasTouch: true,
    locale: 'he-IL',
  },
  projects: [
    { name: 'ipad-landscape', use: { viewport: { width: 1024, height: 768 } } },
    { name: 'ipad-portrait', use: { viewport: { width: 1024, height: 1366 } } },
  ],
  webServer: {
    command: `python3 -m http.server --bind 127.0.0.1 ${port} --directory dist`,
    url: `http://127.0.0.1:${port}/`,
    reuseExistingServer: true,
  },
});
