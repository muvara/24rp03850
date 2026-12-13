const fs = require('fs');
const path = require('path');

function safeUnlink(relativeOrAbsolutePath) {
  if (!relativeOrAbsolutePath) return;
  const resolved = path.isAbsolute(relativeOrAbsolutePath)
    ? relativeOrAbsolutePath
    : path.join(process.cwd(), relativeOrAbsolutePath);

  fs.unlink(resolved, (err) => {
    if (err && err.code !== 'ENOENT') {
      console.error('File cleanup warning:', err.message);
    }
  });
}

module.exports = { safeUnlink };
