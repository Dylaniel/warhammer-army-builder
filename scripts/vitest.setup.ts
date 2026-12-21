// Vitest setup file (vitest.config.mts, `setupFiles`): runs before every test file.
// Git exports GIT_DIR, GIT_INDEX_FILE and more to hooks and to `git rebase -x` commands. A test
// that runs git in a temp folder would then act on that repository instead, so none are kept.
for (const key of Object.keys(process.env)) {
  if (/^GIT_/i.test(key)) delete process.env[key];
}
