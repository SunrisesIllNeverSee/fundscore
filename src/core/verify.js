'use strict';

const dns = require('dns');
const http = require('http');
const https = require('https');
const net = require('net');
const { listFiles } = require('./loader');
const { score, buildContext } = require('./scorer');
const { githubSlug, slugIn, projectNames, bare } = require('./identity');

/**
 * Outside proof, only when asked for (--verify).
 *
 * Scoring by itself opens no connection. This module opens the links a repo
 * gives as proof, and asks public registries and GitHub about it. A repo can
 * be anyone's and a page can say anything, so:
 *  - only public internet addresses, on the normal web ports, are contacted,
 *    and that is checked on the address actually used, on every redirect
 *  - no cookie, token or file is ever sent
 *  - time, size, redirects and the number of requests are limited
 *  - nothing a page says is repeated in a report: pages are only measured
 *
 * The network here may be slow, filtered or missing, and that says nothing
 * about the repo. Only an answer can count against it; silence never does.
 */

// A slow line gets a second, longer try. The whole run still has an end.
const TIMEOUTS = [10000, 20000];
const MAX_TOTAL = 90000;
const TRANSIENT = new Set(['ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'EPIPE', 'ENETUNREACH', 'EHOSTUNREACH', 'ECONNABORTED']);
// Two well-known names that have nothing to do with each other or with any
// repo. If both are found, name lookup works, and "no such name" means it.
const KNOWN_HOSTS = ['example.com', 'wikipedia.org'];
const KNOWN_MAIL = ['gmail.com', 'outlook.com'];
const MAX_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 4;
const MAX_REQUESTS = 40;
const AT_ONCE = 4;

// --- Which addresses may be contacted ---

const CLOSED = new net.BlockList();
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16],
  ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16],
  ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
]) CLOSED.addSubnet(address, bits, 'ipv4');
// Documentation, Teredo and 6to4 ranges: the last two carry IPv4 addresses inside.
for (const [address, bits] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) CLOSED.addSubnet(address, bits, 'ipv6');
const GLOBAL_V6 = new net.BlockList();
GLOBAL_V6.addSubnet('2000::', 3, 'ipv6');

/** True only for an address on the public internet. */
function isPublicAddress(address) {
  const version = net.isIP(address);
  if (version === 4) return !CLOSED.check(address, 'ipv4');
  // IPv6 outside 2000::/3 is loopback, private, link-local or IPv4 in disguise.
  return version === 6 && GLOBAL_V6.check(address, 'ipv6') && !CLOSED.check(address, 'ipv6');
}

class NotPublic extends Error {}
// The name is public, but leads to a private address from here. That can be the
// repo's doing or this network's, so it is refused without blaming either.
class PrivateHere extends NotPublic {}

/** DNS lookup that refuses a name if any of its addresses is not public. */
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (err, found) => {
    if (err) return callback(err);
    if (!found.length || !found.every((a) => isPublicAddress(a.address))) return callback(new PrivateHere('not a public address'));
    return options.all ? callback(null, found) : callback(null, found[0].address, found[0].family);
  });
}

/** Parse a URL and throw unless it is plain web traffic to a public place. */
function checkUrl(text) {
  const url = new URL(text);
  if (!/^https?:$/.test(url.protocol) || url.username || url.password || (url.port && !['80', '443'].includes(url.port)))
    throw new NotPublic('not a plain web address');
  // A literal address skips the DNS lookup, so it is checked here.
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) ? !isPublicAddress(host) : !host.includes('.') || /\.(?:local|localhost|internal|intranet|lan|home|corp|test|invalid|example)\.?$/i.test(host))
    throw new NotPublic('not a public address');
  return url;
}

function requestOnce(url, accept, timeout = TIMEOUTS[0]) {
  return new Promise((resolve, reject) => {
    const request = (url.protocol === 'https:' ? https : http).get(
      url,
      {
        agent: false,
        lookup: publicLookup,
        // Node gives each address of a host 250 ms, which a slow line misses.
        autoSelectFamilyAttemptTimeout: 2500,
        headers: { 'user-agent': 'fundscore (+https://github.com/SunrisesIllNeverSee/fundscore)', accept, 'accept-encoding': 'identity' },
      },
      (response) => {
        const chunks = [];
        let size = 0;
        const done = () => resolve({ status: response.statusCode, location: response.headers.location, body: Buffer.concat(chunks).toString('utf8') });
        response.on('data', (chunk) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= MAX_BYTES) {
            done();
            request.destroy();
          }
        });
        response.on('end', done);
        response.on('error', reject);
      },
    );
    const timer = setTimeout(() => request.destroy(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })), timeout);
    request.on('close', () => clearTimeout(timer));
    request.on('error', reject);
  });
}

/** GET a public page. Every redirect goes through the same checks. */
async function fetchPublic(address, accept = 'text/html,*/*', { request = requestOnce, timeout } = {}) {
  let url = checkUrl(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const { status, location, body } = await request(url, accept, timeout);
    if (![301, 302, 303, 307, 308].includes(status) || !location) return { status, body, url: url.href };
    url = checkUrl(new URL(location, url).href);
  }
  throw new Error('too many redirects');
}

// --- Reading what came back ---

/** Text a visitor could read: no tags, scripts or styles. */
function pageText(html) {
  let text = '';
  let at = 0;
  const lower = html.toLowerCase();
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) return text + html.slice(at);
    text += html.slice(at, open) + ' ';
    const block = ['script', 'style'].find((tag) => lower.startsWith(tag, open + 1));
    const close = block ? lower.indexOf('</' + block, open) : open;
    const end = close < 0 ? -1 : html.indexOf('>', close);
    if (end < 0) return text;
    at = end + 1;
  }
  return text;
}

const PRICE = /(?:[$€£]\s?\d[\d,.]{0,12}|\b\d[\d,.]{0,12}\s?(?:USD|EUR|GBP)\b)/g;
const RECURRING = /(?:[$€£]\s?\d[\d,.]{0,12}|\b\d[\d,.]{0,12}\s?(?:USD|EUR|GBP))[^$€£]{0,40}?(?:\/|\bper\b|\ba\b|\bbilled\b)?\s*(?:mo\b|month|yr\b|year|annual)/i;
const PARKED = /domain (?:is|may be) for sale|buy this domain|this domain is parked|parked free/i;
const MISSING_PAGE = /\b404\b|page (?:not|could not be|can't be) found|does not exist/i;

const yes = (detail) => ({ ok: true, detail });
const no = (detail) => ({ ok: false, detail });
const unsure = (detail) => ({ ok: null, detail });

/** What an answer means before its content is read, or null if it is fine. */
function troubleWith(response, what) {
  const { status } = response;
  if (status >= 200 && status < 300) return null;
  return status === 404 || status === 410 ? no(`${what} was not found (${status}).`) : unsure(`${what} answered ${status}, so it could not be checked.`);
}

const PROBES = {
  async page({ url, expect }, { get, names, slug }) {
    const response = await get(url);
    const host = new URL(url).hostname.replace(/^www\./, '');
    const trouble = troubleWith(response, `The page at ${host}`);
    if (trouble) return trouble;
    const text = pageText(response.body);
    const title = (response.body.slice(0, 20000).match(/<title[^>]*>([^<]{0,300})/i) || [])[1] || '';
    if (PARKED.test(text.slice(0, 5000))) return no(`${host} is a parked domain.`);
    if (MISSING_PAGE.test(title)) return no(`The page at ${host} opens, but only to say it was not found.`);
    if (expect === 'page') return yes(`The page at ${host} opens.`);
    if (expect === 'own') {
      const page = bare(response.body);
      const named = names.some((name) => page.includes(name)) || (slug && response.body.toLowerCase().includes('github.com/' + slug.toLowerCase()));
      return named ? yes(`${host} opens and names this project.`) : unsure(`${host} opens, but nothing on the page names this project.`);
    }
    const prices = new Set((text.match(PRICE) || []).map((p) => p.replace(/\s/g, '')));
    const none = `The page at ${host} opens, but no ${expect === 'tiers' ? 'second price' : expect === 'recurring' ? 'price per month or year' : 'price'} could be read on it.`;
    if (expect === 'recurring') return RECURRING.test(text) ? yes(`The page at ${host} shows a price per month or year.`) : unsure(none);
    return prices.size >= (expect === 'tiers' ? 2 : 1) ? yes(`The page at ${host} shows ${prices.size === 1 ? 'a price' : `${prices.size} prices`}.`) : unsure(none);
  },

  async mail({ domain }, { resolveMx, mailLookupWorks }) {
    if (!/^[\w-]+(?:\.[\w-]+)+$/.test(domain)) return unsure('The address could not be read.');
    const none = async () => ((await mailLookupWorks()) ? no(`${domain} does not accept mail.`) : unsure(`${domain} could not be looked up.`));
    try {
      const records = await resolveMx(domain);
      return records.some((r) => r.exchange) ? yes(`${domain} accepts mail; no message was sent.`) : await none();
    } catch (err) {
      return ['ENOTFOUND', 'ENODATA'].includes(err.code) ? none() : unsure(`${domain} could not be looked up.`);
    }
  },

  async discord({ code }, { api }) {
    const { status, data } = await api(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`);
    if (status === 404) return no('The Discord invite has expired or never existed.');
    const members = Number(data?.approximate_member_count);
    return members > 0 ? yes(`The Discord invite works: about ${members} member(s).`) : unsure('Discord did not say whether the invite works.');
  },

  async ci({ slug }, { api }) {
    const repo = await api(`https://api.github.com/repos/${slug}`);
    if (repo.status !== 200 || !repo.data?.default_branch) return unsure(hidden(repo.status));
    const runs = await api(`https://api.github.com/repos/${slug}/actions/runs?branch=${encodeURIComponent(repo.data.default_branch)}&event=push&status=completed&per_page=30`);
    const list = (runs.data?.workflow_runs || []).filter((r) => r.head_branch === repo.data.default_branch);
    if (!list.length) return unsure('GitHub shows no finished run on the main branch.');
    const latest = list.filter((r) => r.head_sha === list[0].head_sha && r.conclusion !== 'skipped' && r.conclusion !== 'cancelled');
    const failed = latest.filter((r) => r.conclusion !== 'success' && r.conclusion !== 'neutral').length;
    if (!latest.length) return unsure('The latest run on the main branch was cancelled or skipped.');
    return failed ? no(`${failed} of ${latest.length} run(s) on the latest main-branch commit failed.`) : yes('The latest run on the main branch passed.');
  },

  async releases({ slug }, { api }) {
    const { status, data } = await api(`https://api.github.com/repos/${slug}/releases?per_page=10`);
    if (status !== 200 || !Array.isArray(data)) return unsure(hidden(status));
    const count = data.filter((r) => !r.draft).length;
    return count >= 3 ? yes(`${count === 10 ? '10 or more' : count} releases published on GitHub.`) : unsure(`GitHub shows ${count} published release(s).`);
  },

  async stars({ slug, atLeast }, { api }) {
    const { status, data } = await api(`https://api.github.com/repos/${slug}`);
    if (status !== 200 || !data) return unsure(hidden(status));
    const stars = Number(data.stargazers_count) || 0;
    return stars >= atLeast ? yes(`${stars} GitHub stars.`) : unsure(`${stars} GitHub star(s).`);
  },

  async package(probe, tools) {
    const found = await readPackage(probe, tools);
    return found.trouble || yes(`Published on ${found.where}, and its page points back to this repo.`);
  },

  async versions(probe, tools) {
    const found = await readPackage(probe, tools);
    if (found.trouble) return found.trouble.ok === false ? unsure(found.trouble.detail) : found.trouble;
    return found.versions >= 3 ? yes(`${found.versions} versions published on ${found.where}.`) : unsure(`${found.versions} version(s) published on ${found.where}.`);
  },

  async downloads(probe, tools) {
    const found = await readPackage(probe, tools);
    if (found.trouble) return unsure(found.trouble.detail);
    const { name } = probe;
    const count =
      probe.registry === 'npm'
        ? Number((await tools.api(`https://api.npmjs.org/downloads/point/last-month/${name}`)).data?.downloads)
        : probe.registry === 'pypi'
          ? Number((await tools.api(`https://pypistats.org/api/packages/${name}/recent`)).data?.data?.last_month)
          : Math.round(found.downloads90 / 3);
    if (!Number.isFinite(count)) return unsure(`${found.where} gave no download count.`);
    const text = `${count.toLocaleString('en-US')} downloads in a month on ${found.where}`;
    return count >= probe.atLeast ? yes(`${text}.`) : unsure(`${text}; ${probe.atLeast.toLocaleString('en-US')} needed.`);
  },
};

const hidden = (status) => {
  if (status === 404) return 'GitHub shows no public repository here.';
  // 60 an hour for each address, which shared build machines often use up.
  if (status === 403 || status === 429) return 'GitHub limits how often it can be asked without an account, and that limit is reached; try again in an hour.';
  return `GitHub answered ${status}, so it could not be checked.`;
};

/** Look a package up, and make sure it is this repo's and not a namesake. */
async function readPackage({ registry, name, slug }, { api }) {
  const where = { npm: 'npm', pypi: 'PyPI', crates: 'crates.io' }[registry];
  // Anything else is not a package name, and would change the address asked.
  if (!/^(?:@[\w-][\w.-]*\/)?[\w-][\w.-]*$/.test(name)) return { trouble: unsure(`The name in the package file is not one ${where} can have.`) };
  const address = {
    npm: `https://registry.npmjs.org/${name}`,
    pypi: `https://pypi.org/pypi/${name}/json`,
    crates: `https://crates.io/api/v1/crates/${name}`,
  }[registry];
  const { status, data } = await api(address);
  if (status === 404) return { trouble: no(`No package with this name on ${where}.`) };
  if (status !== 200 || !data) return { trouble: unsure(`${where} could not be read.`) };
  const links = { npm: [data.repository?.url, data.repository, data.homepage], pypi: [data.info?.home_page, ...Object.values(data.info?.project_urls || {})], crates: [data.crate?.repository, data.crate?.homepage] }[registry];
  const ours = slug && links.some((link) => slugIn(link)?.toLowerCase() === slug.toLowerCase());
  if (!ours) return { trouble: unsure(`A package with this name is on ${where}, but its page does not point back to this repo.`) };
  const versions = { npm: () => Object.keys(data.versions || {}), pypi: () => Object.keys(data.releases || {}), crates: () => data.versions || [] }[registry]().length;
  return { where, versions, downloads90: Number(data.crate?.recent_downloads) };
}

/** Several probes, one answer: any proof will do; one "could not tell" is not a no. */
function combine(results) {
  const good = results.find((r) => r.ok === true);
  if (good) return good;
  const detail = [...new Set(results.map((r) => r.detail))].join(' ');
  return results.every((r) => r.ok === false) ? no(detail) : unsure(detail);
}

/**
 * Score a repo, then go and look at the proof it points to.
 * @param {string} repoRoot
 * @param {{fetcher?: Function, resolveMx?: Function, lookup?: Function}} [options] -
 *   replace the network, for tests
 * @returns {Promise<object>} the same report as score(), with verification.ran
 */
async function scoreVerified(repoRoot, { fetcher = fetchPublic, resolveMx = dns.promises.resolveMx, lookup = dns.promises.lookup } = {}) {
  const offline = score(repoRoot);
  const ctx = buildContext(offline.repoRoot, listFiles(offline.repoRoot));
  const seen = new Map();
  const waiting = [];
  let running = 0;
  const turn = () => (running < AT_ONCE ? (running++, Promise.resolve()) : new Promise((go) => waiting.push(go)));
  const free = () => (waiting.length ? waiting.shift()() : running--);

  // Asked at most once a run, and only when a name was not found.
  const once = (ask) => {
    let answer;
    return () => (answer = answer || ask().then(() => true, () => false));
  };
  const lookupWorks = once(() => Promise.all(KNOWN_HOSTS.map((name) => lookup(name))));
  const mailLookupWorks = once(async () => {
    const found = await Promise.all(KNOWN_MAIL.map((name) => resolveMx(name)));
    if (!found.every((records) => records.length)) throw new Error('no mail records for known names');
  });

  const started = Date.now();
  const patient = async (url, accept) => {
    for (const [i, timeout] of TIMEOUTS.entries()) {
      const left = MAX_TOTAL - (Date.now() - started);
      if (left <= 0) throw new Error('out of time');
      try {
        return await fetcher(url, accept, { timeout: Math.min(timeout, left) });
      } catch (err) {
        if (i === TIMEOUTS.length - 1 || !TRANSIENT.has(err.code)) throw err;
      }
    }
  };

  const get = (url, accept) => {
    if (!seen.has(url)) {
      if (seen.size >= MAX_REQUESTS) return Promise.reject(new Error('request limit reached'));
      seen.set(url, turn().then(() => patient(url, accept)).finally(free));
    }
    return seen.get(url);
  };
  const api = async (url) => {
    const { status, body } = await get(url, 'application/json');
    try {
      return { status, data: JSON.parse(body) };
    } catch {
      return { status, data: null };
    }
  };

  const slug = githubSlug(ctx);
  const tools = { get, api, resolveMx, mailLookupWorks, names: projectNames(ctx), slug };
  const run = async (probe) => {
    try {
      return await PROBES[probe.type](probe, tools);
    } catch (err) {
      if (err instanceof PrivateHere) return unsure('From here the link leads to a private address, so it was not opened.');
      if (err instanceof NotPublic) return no('The link does not lead to a public web address, so it was not opened.');
      if (err.code === 'ENOTFOUND' && (await lookupWorks())) return no('The domain does not exist.');
      return unsure('It could not be reached, so it was not checked.');
    }
  };

  const checks = [...offline.coverage.checks, ...offline.momentum.checks, ...offline.business.checks].filter(
    (c) => c.probes && c.level !== 'proven' && c.weight > 0 && c.status !== 'not_applicable',
  );
  const proofs = Object.fromEntries(await Promise.all(checks.map(async (c) => [c.id, combine(await Promise.all(c.probes.map(run)))])));
  return score(repoRoot, { proofs });
}

module.exports = { scoreVerified, fetchPublic, isPublicAddress, checkUrl, publicLookup, pageText };
