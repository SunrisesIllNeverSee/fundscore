'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Read a file from the workspace root. Returns null if not found.
 * @param {string} repoRoot - absolute path to repo
 * @param {string} filePath - relative path within repo
 * @returns {string|null}
 */
function readFile(repoRoot, filePath) {
  const full = path.resolve(repoRoot, filePath);
  try {
    return fs.readFileSync(full, 'utf8');
  } catch {
    return null;
  }
}

/**
 * Check if a file exists (case-insensitive match within a directory level).
 * Returns the actual matched path (relative) or null.
 * @param {string} repoRoot
 * @param {string} filePath - relative path with filename to find
 * @returns {string|null}
 */
function findFile(repoRoot, filePath) {
  const dir = path.resolve(repoRoot, path.dirname(filePath));
  const target = path.basename(filePath).toLowerCase();
  try {
    const entries = fs.readdirSync(dir);
    const match = entries.find((e) => e.toLowerCase() === target);
    if (match) return path.join(path.dirname(filePath), match);
    return null;
  } catch {
    return null;
  }
}

const README_NAMES = [
  'README.md',
  'README.rst',
  'README.mdx',
  'README.txt',
  'README',
  '.github/README.md',
  'docs/README.md',
];

/** The README GitHub would show, whatever its format. */
function findReadme(repoRoot) {
  for (const name of README_NAMES) {
    const found = findFile(repoRoot, name);
    if (found) return found;
  }
  return null;
}

/**
 * Recursively list all files in a directory, up to maxDepth.
 * Returns relative paths.
 * @param {string} repoRoot
 * @param {number} maxDepth
 * @returns {string[]}
 */
function listFiles(repoRoot, maxDepth = 4) {
  const results = [];
  function walk(dir, depth) {
    if (depth > maxDepth) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') && !['.fundscore.yml', '.github'].includes(entry.name))
        continue;
      const rel = path.relative(repoRoot, path.join(dir, entry.name));
      if (entry.isDirectory()) {
        const skip = [
          'node_modules',
          'dist',
          'build',
          '.git',
          'coverage',
          '.nyc_output',
        ];
        if (skip.includes(entry.name)) continue;
        walk(path.join(dir, entry.name), depth + 1);
      } else {
        results.push(rel);
      }
    }
  }
  walk(repoRoot, 0);
  return results;
}

/**
 * Load the optional .fundscore.yml override file.
 * Returns a plain object or {} if not present; rejects malformed configuration.
 * @param {string} repoRoot
 * @returns {object}
 */
function loadOverrides(repoRoot) {
  const yaml = require('js-yaml');
  const raw = readFile(repoRoot, '.fundscore.yml');
  if (!raw) return {};
  try {
    const config = yaml.load(raw) ?? {};
    if (typeof config !== 'object' || Array.isArray(config)) throw new Error('Expected a YAML mapping');
    for (const key of ['lens', 'weights', 'businessWeights', 'required', 'businessRequired', 'scoring', 'thresholds']) {
      if (config[key] !== undefined && (!config[key] || typeof config[key] !== 'object' || Array.isArray(config[key]))) throw new Error(key + ' must be a mapping');
    }
    for (const key of ['required', 'businessRequired']) {
      if (Object.values(config[key] || {}).some(value => typeof value !== 'boolean')) throw new Error(key + ' must contain boolean values');
    }
    return config;
  } catch (err) {
    throw new Error('Invalid .fundscore.yml: ' + err.message, { cause: err });
  }
}

module.exports = { readFile, findFile, findReadme, listFiles, loadOverrides };
