'use strict';

const { execFileSync } = require('child_process');
const { listFiles } = require('./loader');

// What this project is called and where it lives, so that outside proof can be
// tied back to it. Reads only the repo; nothing here opens a connection.

const GITHUB = /github\.com[:/]+([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[/#?"'\s]|$)/i;

/** owner/name in a GitHub address of any form, or null. */
function slugIn(text) {
  const m = String(text || '').match(GITHUB);
  return m ? `${m[1]}/${m[2]}` : null;
}

/** Deep listing for things that sit far down the tree, read on first use. */
function allFiles(ctx) {
  if (!ctx.allFiles) {
    const deep = ctx.repoRoot ? listFiles(ctx.repoRoot, 12) : [];
    ctx.allFiles = deep.length ? deep : ctx.files || [];
  }
  return ctx.allFiles;
}

const json = (text) => {
  try {
    return JSON.parse(text) || {};
  } catch {
    return {};
  }
};

/** owner/name on GitHub, from the git remote or package.json. */
function githubSlug(ctx) {
  if (ctx.slug !== undefined) return ctx.slug;
  let remote = '';
  try {
    remote = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
      cwd: ctx.repoRoot, encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    // no git, no remote
  }
  const pkg = json(ctx.readFile('package.json'));
  ctx.slug = slugIn(remote) || slugIn(pkg.repository?.url || pkg.repository);
  return ctx.slug;
}

const field = (text, name) => (text.match(new RegExp(`^\\s*${name}\\s*=\\s*["']([^"']+)["']`, 'm')) || [])[1];

/** Packages this repo is set up to publish: { registry, name, file }. */
function packages(ctx) {
  if (ctx.packages) return ctx.packages;
  const found = [];
  const files = allFiles(ctx)
    .filter((f) => /(?:^|[\\/])(?:package\.json|pyproject\.toml|Cargo\.toml)$/.test(f) && !/(?:^|[\\/])(?:examples?|tests?|fixtures?|templates?|demos?|node_modules|vendor)[\\/]/i.test(f))
    .sort((a, b) => a.split(/[\\/]/).length - b.split(/[\\/]/).length || (a < b ? -1 : 1));
  for (const file of files) {
    const text = ctx.readFile(file) || '';
    if (/package\.json$/.test(file)) {
      const p = json(text);
      if (p.name && p.version && !p.private && (p.main || p.bin || p.exports || p.module || p.files))
        found.push({ registry: 'npm', name: String(p.name), file });
    } else if (/pyproject\.toml$/.test(file)) {
      const section = text.split(/^\[(?:project|tool\.poetry)\]\s*$/m)[1];
      const name = section && field(section, 'name');
      if (name) found.push({ registry: 'pypi', name, file });
    } else {
      const section = (text.split(/^\[package\]\s*$/m)[1] || '').split(/^\[/m)[0];
      const name = field(section, 'name');
      if (name && !/^\s*publish\s*=\s*(?:false|\[\s*\])/m.test(section)) found.push({ registry: 'crates', name, file });
    }
    if (found.length >= 3) break;
  }
  ctx.packages = found;
  return found;
}

const GENERIC = new Set(['app', 'web', 'www', 'api', 'docs', 'core', 'main', 'server', 'client', 'monorepo', 'sdk', 'cli', 'site', 'website', 'the', 'project', 'platform', 'frontend', 'backend', 'readme', 'mcp', 'package', 'packages']);
const bare = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Names a page would use for this project, normalized to letters and digits. */
function projectNames(ctx) {
  const slug = githubSlug(ctx);
  const raw = [slug && slug.split('/')[1], ...packages(ctx).map((p) => p.name.split('/').pop())];
  const title = (ctx.readFile('README.md') || '').match(/^#\s+(.+)$/m);
  if (title) raw.push(title[1].replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1').split(/\s[-–—|:]\s|:\s/)[0]);
  const names = new Set();
  for (const name of raw.filter(Boolean)) {
    names.add(bare(name));
    names.add(bare(String(name).replace(/[-_ .](?:app|web|mcp|server|cli|sdk|js|ts|py|python|api|core|ui|site|website|monorepo|oss)$/i, '')));
  }
  return [...names].filter((n) => n.length >= 3 && n.length <= 40 && !GENERIC.has(n));
}

module.exports = { allFiles, githubSlug, slugIn, packages, projectNames, bare };
