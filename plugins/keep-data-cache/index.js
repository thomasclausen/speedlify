module.exports = {
  // Restore file/directory cached in previous builds.
  // Does not do anything if:
  //  - the file/directory already exists locally
  //  - the file/directory has not been cached yet
  async onPreBuild({ utils }) {
    await utils.cache.restore('./results');
    await utils.cache.restore('./logs');
    // Restoring the old path lets the first v2 build import existing history.
    await utils.cache.restore('./_data/results');
  },
  // Cache file/directory for future builds.
  // Does not do anything if:
  //  - the file/directory does not exist locally
  async onPostBuild({ utils }) {
    await utils.cache.save('./results');
    await utils.cache.save('./logs');
    // Keep the untouched originals as a fallback after migration.
    await utils.cache.save('./_data/results');
  }
};
