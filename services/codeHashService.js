const AdmZip = require('adm-zip');
const crypto = require('crypto');
const path = require('path');
const db = require('../config/db');

const IGNORED_PATH_PARTS = [
  'node_modules/',
  '.git/',
  'vendor/',
  'dist/',
  'build/',
  '__pycache__/',
  '.venv/',
  '.next/',
];

const IGNORED_FILENAMES = new Set([
  'package-lock.json',
  'yarn.lock',
  'pnpm-lock.yaml',
  'composer.lock',
  '.gitignore',
  '.env',
  '.env.example',
]);

const SOURCE_EXTENSIONS = new Set([
  '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx',
  '.py', '.php', '.java', '.c', '.cpp', '.h', '.ino',
  '.html', '.ejs', '.css', '.scss', '.sql', '.dart', '.go',
]);

/**
 * Extracts SHA-256 hashes of meaningful source files inside a ZIP archive,
 * ignoring dependencies, lockfiles, build output, and trivial stubs (< 80 bytes).
 */
function extractMeaningfulSourceHashes(zipFilePath) {
  const zip = new AdmZip(zipFilePath);
  const entries = zip.getEntries();
  const hashes = [];

  for (const entry of entries) {
    if (entry.isDirectory) continue;

    const normalizedName = entry.entryName.replace(/\\/g, '/');
    const lowerName = normalizedName.toLowerCase();
    const baseName = path.posix.basename(lowerName);
    const ext = path.posix.extname(lowerName);

    if (IGNORED_PATH_PARTS.some((part) => lowerName.includes(part))) continue;
    if (IGNORED_FILENAMES.has(baseName)) continue;
    if (!SOURCE_EXTENSIONS.has(ext)) continue;

    const content = entry.getData();
    if (!content || content.length < 80) continue;

    const sha256 = crypto.createHash('sha256').update(content).digest('hex');
    hashes.push({ fileName: normalizedName, sha256 });
  }

  return hashes;
}

/**
 * Checks whether >= 60% of meaningful source files match any OTHER project in SourceCodeHash.
 */
async function verifyZipSourceOriginality(projectCode, zipFilePath) {
  const uploadedHashes = extractMeaningfulSourceHashes(zipFilePath);
  if (uploadedHashes.length === 0) {
    return {
      totalFilesChecked: 0,
      matchedFilesCount: 0,
      matchPercentage: 0,
      isCloneBlocked: false,
      matchedProjectCode: null,
      hashes: [],
    };
  }

  const shaList = [...new Set(uploadedHashes.map((h) => h.sha256))];
  const placeholders = shaList.map(() => '?').join(',');

  const [matches] = await db.query(
    `SELECT ProjectCode, FileSHA256
     FROM SourceCodeHash
     WHERE ProjectCode <> ? AND FileSHA256 IN (${placeholders})`,
    [projectCode, ...shaList]
  );

  const overlapByProject = new Map();
  for (const row of matches) {
    if (!overlapByProject.has(row.ProjectCode)) {
      overlapByProject.set(row.ProjectCode, new Set());
    }
    overlapByProject.get(row.ProjectCode).add(row.FileSHA256);
  }

  let bestMatchProject = null;
  let maxMatchedFiles = 0;

  for (const [otherCode, matchedSet] of overlapByProject.entries()) {
    const count = uploadedHashes.filter((h) => matchedSet.has(h.sha256)).length;
    if (count > maxMatchedFiles) {
      maxMatchedFiles = count;
      bestMatchProject = otherCode;
    }
  }

  const matchPercentage = Number(
    ((maxMatchedFiles / uploadedHashes.length) * 100).toFixed(2)
  );

  return {
    totalFilesChecked: uploadedHashes.length,
    matchedFilesCount: maxMatchedFiles,
    matchPercentage,
    isCloneBlocked: matchPercentage >= 60,
    matchedProjectCode: bestMatchProject,
    hashes: uploadedHashes,
  };
}

module.exports = { extractMeaningfulSourceHashes, verifyZipSourceOriginality };
