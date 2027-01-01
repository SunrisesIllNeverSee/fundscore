'use strict';

const { claimLines, isUnrealized, readmeLinks, visibleLines, THIRD_PARTY } = require('./evidence');
const { runChecks, proven, shown, said, missing, partly } = require('./checks');
const { githubSlug, packages } = require('./identity');
const { findDocument, hasSection } = require('./substance');

/**
 * Business: does the repo say who it is for, what is for sale, and who to talk to?
 *
 * Words on the subject earn the least. A specific claim or a link earns more,
 * because there is something to check. Only proof earns everything, and for
 * most of these the proof is outside the repo, so it takes --verify.
 */

// Our pick, not a measured line: enough use that it is not just the author.
const ADOPTION = { downloads: 1000, stars: 100 };

const RISK_HEADING = /\brisks?\b|limitations?|caveats?|known issues|what (?:this|it) (?:cannot|can't|does not|doesn't)/i;

function section(content, heading) {
  const lines = content.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6}\s/.test(l) && heading.test(l));
  const level = lines[start].match(/^#+/)[0].length;
  const end = lines.findIndex((l, i) => i > start && /^#{1,6}\s/.test(l) && l.match(/^#+/)[0].length <= level);
  return lines.slice(start + 1, end < 0 ? undefined : end).join('\n');
}

const ownLink = (ctx, pattern) =>
  readmeLinks(ctx).find((l) => !THIRD_PARTY.test(l.host) && pattern.test(l.url));

function adoptionProbes(ctx) {
  const slug = githubSlug(ctx);
  return [
    ...packages(ctx).map((p) => ({ type: 'downloads', ...p, slug, atLeast: ADOPTION.downloads })),
    ...(slug ? [{ type: 'stars', slug, atLeast: ADOPTION.stars }] : []),
  ];
}

const RULES = [
  {
    id: 'hosted-offer', label: 'A version people can sign up for (hosted, cloud or app)', weight: 2,
    proof: 'Link the page where people sign up or start using it, and make sure it opens.',
    probe: (link) => [{ type: 'page', url: link.url, expect: 'page' }],
    files: ['README.md'],
    mention: /\b(?:cloud|hosted|managed|saas|sign ?up)\b/i,
    claim: /\b(?:cloud|hosted|managed|enterprise)[- ](?:version|offering|service|platform|solution|instance|plan|edition)\b|\b(?:our|we offer (?:a|an)) (?:\w+ )?cloud\b|\b(?:sign up|create an account|start)\b.{0,40}\b(?:free|cloud|trial|account)\b|\bfree (?:trial|tier|plan)\b/i,
    link: /^https?:\/\/(?:app|cloud|dashboard|console|studio|platform|portal|my|login|signup|accounts?)\.[\w-]+\.\w+|\/(?:sign-?up|register|signin|login|cloud|get-started)(?:[/?#]|$)|^https?:\/\/[\w-]+\.(?:app|cloud)(?:[/?#]|$)/i,
  },
  {
    id: 'monetization-clarity', label: 'How it makes money is stated (prices, paid or enterprise version)', weight: 2,
    proof: 'Link a pricing page that shows a price.',
    probe: (link) => [{ type: 'page', url: link.url, expect: 'price' }],
    files: ['README.md','FUNDING.md','BUSINESS.md','PRICING.md'],
    mention: /\b(?:revenue|monetiz\w*|pricing|subscription|freemium|saas|paying|paid|business model)\b/i,
    claim: /\$\s*[1-9][\d,.]*(?:\s*\/\s*(?:mo(?:nth)?|yr|year|user|seat)|\s+per\s+(?:month|year|user|seat))|\b(?:we|our (?:company|business|product))\s+(?:charge|sell|earn|collect|generate|monetiz\w*)\b.{3,}|\b(?:revenue|business) model\s*:\s*(?:subscription|licens\w*|usage-based|transaction fees?|commission|advertising|services)\b|\b(?:commercial|enterprise|paid|pro) (?:licen[cs]e|edition|plan|version|features?|support|tier)\b|\bcontact (?:our )?sales\b/i,
    link: /\/pricing\b|\/plans(?:[/?#]|$)|\/enterprise(?:[/?#]|$)/i,
  },
  {
    id: 'contact-route', label: 'A way to reach the people behind it (their own email or a booking link)', weight: 2,
    proof: 'Give an email at a working domain, or a booking or contact page that opens.',
    probe: (link) => (/^mailto:|^[^/]+@/.test(link.url) ? [{ type: 'mail', domain: link.url.split('@').pop().replace(/[?>].*$/, '').toLowerCase() }] : [{ type: 'page', url: link.url, expect: 'page' }]),
    files: ['README.md','FUNDING.md','TEAM.md','SUPPORT.md'],
    mention: /\b(?:contact|reach out|get in touch|email)\b/i,
    claim: /(?!\S*(?:example|noreply|users\.noreply))[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}\b/i,
    link: /(?:calendly\.com|cal\.com|savvycal\.com|zcal\.co)\/\S+|\/(?:contact|book-a-demo|demo-request|talk-to-us|contact-sales)(?:[-/?#]|$)/i,
    anyHost: true,
    mailto: true,
    allowPlan: true,
  },
  {
    id: 'audience-customer', label: 'Who it is for is named', weight: 2,
    proof: 'Name who it is for in the README: "for support teams", not "for users".',
    self: true,
    files: ['README.md'],
    mention: /\b(?:customers?|users?|clients?|audience)\b/i,
    claim: /\b(?:for|helps?|lets?|enables?|allows?|used by|built for|designed for|made for|aimed at)\s+(?:\w+[ -]){0,3}(?:developers?|engineers?|teams?|companies|businesses|startups?|founders?|enterprises?|organi[sz]ations?|agencies|freelancers?|creators?|designers?|marketers?|analysts?|scientists?|researchers?|students?|teachers?|schools?|hospitals?|doctors?|clinics?|patients?|lawyers?|accountants?|retailers?|merchants?|shops?|operators?|admins?|administrators?|maintainers?|builders?|investors?|homeowners?|families|customers|owners?|makers|sellers?|product managers?)\b/i,
    allowPlan: true,
  },
  {
    id: 'market-evidence', label: 'What it replaces or competes with is named', weight: 2,
    proof: 'Name what it replaces and link a public source for it, such as the other product or a market report.',
    probe: (link) => [{ type: 'page', url: link.url, expect: 'page' }],
    files: ['README.md','FUNDING.md','COMPARABLES.md','MARKET.md','RESEARCH.md'],
    mention: /\b(?:tam|sam|som|market size|competitors?|comparables?|positioning|cagr|alternatives?)\b/i,
    claim: /\b(?:TAM|SAM|SOM|[Mm]arket [Ss]ize)\s*[:=]?\s*\$\s*[1-9][\d,.]*\s*(?:[kKmMbBtT]\b|million|billion|trillion)|\b[Cc]ompetitors?\s*:\s*[A-Z][\w.-]+(?:\s*,\s*[A-Z][\w.-]+)+|\b[Aa]lternatives?\s+(?:to|for)\s+(?:\w+ ){0,3}\[?[A-Z]\w+|\b(?:[Uu]nlike|[Cc]ompared (?:to|with)|[Ii]nstead of|[Rr]eplaces?)\s+(?:\w+ ){0,3}\[?[A-Z]\w+/,
  },
  {
    id: 'traction-evidence', label: 'Who uses it is named, or usage is given in numbers', weight: 2,
    proof: `Show real use. --verify looks for ${ADOPTION.downloads.toLocaleString('en-US')} package downloads in a month or ${ADOPTION.stars} GitHub stars.`,
    always: (ctx) => adoptionProbes(ctx),
    files: ['README.md','FUNDING.md','METRICS.md','TRACTION.md','USERS.md','ADOPTERS.md'],
    mention: /\b(?:traction|users?|customers?|signups?|subscribers?|arr|mrr|revenue|growth|launched|deployed|testimonials?)\b/i,
    claim: /(?:^|[^\d.,-])[1-9][\d,.]*[km]?\+?\s+(?:monthly |weekly |daily )?(?:active\s+|paying\s+|registered\s+)?(?:users?|customers?|signups?|subscribers?|companies|teams|downloads)\b|\$\s*[1-9][\d,.]*\s*[kmb]?\s*(?:arr|mrr|revenue)\b|\b[1-9]\d*(?:\.\d+)?%\s+(?:month-over-month\s+|year-over-year\s+)?growth\b|\b(?:used|trusted|loved) (?:in production )?(?:by|at) (?:\w+ ){0,4}\[?[A-Z]\w+/i,
  },
  {
    id: 'recession-resilience', label: 'People pay again and again (subscription, not one-off)', weight: 1,
    proof: 'Link a pricing page that shows a price per month or year.',
    probe: (link) => [{ type: 'page', url: link.url, expect: 'recurring' }],
    files: ['README.md', 'PRICING.md', 'FUNDING.md', 'BUSINESS.md'],
    mention: /\b(?:subscriptions?|recurring|retainers?|annual (?:contract|plan)|monthly (?:plan|fee)|maintenance contracts?)\b/i,
    claim: /\$\s*[1-9][\d,.]*\s*(?:\/|per |a )\s*(?:mo(?:nth)?|yr|year|user|seat)\b|\b(?:we|our \w+)\s+(?:charge|sell|earn|offer|bill)\b.{0,60}\b(?:subscriptions?|monthly|annual(?:ly)?|per (?:month|year|seat))\b/i,
    link: /\/pricing\b|\/plans(?:[/?#]|$)|\/subscribe(?:[/?#]|$)/i,
  },
  {
    id: 'pricing-power', label: 'There is a higher price to grow into (tiers, usage or enterprise)', weight: 1,
    proof: 'Link a pricing page that shows two or more prices.',
    probe: (link) => [{ type: 'page', url: link.url, expect: 'tiers' }],
    files: ['README.md', 'PRICING.md', 'FUNDING.md', 'BUSINESS.md'],
    mention: /\b(?:premium|enterprise|paid|pro|business)[- ](?:plan|tier|version|edition|features?|support|licen[cs]e)\b|\busage[- ]based\b|\bupsell\b/i,
    claim: /\$\s*\d[\d,.]*[^$]{1,80}\$\s*[1-9][\d,.]*|\b(?:free|starter|hobby|basic)\b.{1,80}\b(?:pro|team|business|enterprise)\b.{0,40}(?:\$|plan|tier)/i,
    link: /\/pricing\b|\/plans(?:[/?#]|$)|\/enterprise(?:[/?#]|$)/i,
  },
  {
    id: 'tech-enabled-margins', label: 'New users can start without you (package, image or sign-up)', weight: 1,
    proof: 'Publish it: a package on npm, PyPI or crates.io whose page points back to this repo.',
    files: ['README.md'],
    mention: /\b(?:self[- ]serve|self[- ]host(?:ed|ing)?|automated|automates?|api)\b/i,
    show: (ctx) => {
      const [first] = packages(ctx);
      const slug = githubSlug(ctx);
      if (first)
        return shown(first.file, `Set up to be published as ${first.name}; not checked.`, {
          probes: packages(ctx).map((p) => ({ type: 'package', ...p, slug })),
        });
      const image = ['Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', 'docker/Dockerfile'].map((f) => ctx.findFile(f)).find(Boolean);
      return image ? shown(image, 'Comes as an image people can run; no published package to check.') : null;
    },
  },
  {
    id: 'contingency-depth', label: 'Names what could go wrong, and what then', weight: 1,
    proof: 'Write a short risks or known-limits section that says what you do about each one.',
    files: ['README.md'],
    mention: /\b(?:risks?|limitations?|caveats?|known issues|fallback|contingency)\b/i,
    show: (ctx) => {
      const readme = ctx.readFile('README.md') || '';
      const { found } = findDocument(ctx, ['RISKS.md', 'docs/RISKS.md', 'LIMITATIONS.md', 'docs/LIMITATIONS.md', 'docs/KNOWN_ISSUES.md']);
      const text = found ? ctx.readFile(found) || '' : hasSection(readme, RISK_HEADING) ? section(readme, RISK_HEADING) : '';
      if (!text) return null;
      // Naming a risk is half of it; the other half is what happens then.
      const answered = /\b(?:mitigat\w*|instead|workaround|work around|fall ?back|plan b|until then|we (?:will|plan|are|use|keep|test)|so that|to avoid|in the meantime|backup)\b/i.test(text);
      return partly(answered ? 1 : 0.5, found || 'README.md', answered ? 'Names its limits and what is done about them.' : 'Names its limits, but not what is done about them.');
    },
  },
];

const details = (rows) => ({
  evidence: [...new Set(rows.map((row) => row.file))],
  evidenceDetails: rows.slice(0, 5).map(({ file, line, text }) => ({ file, line, excerpt: text.slice(0, 240) })),
});

function readRule(rule, ctx) {
  const extra = rule.always ? { probes: rule.always(ctx) } : {};
  const found = rule.show?.(ctx);
  if (found) return found;
  const rows = claimLines(ctx, rule.files);
  const claims = rule.claim ? rows.filter((r) => rule.claim.test(r.text) && (rule.allowPlan || !isUnrealized(r.text))) : [];
  const mail = rule.mailto && visibleLines(ctx).find((r) => !r.fenced && /mailto:[^\s"')]+@/i.test(r.text));
  const link = mail
    ? { ...mail, url: mail.text.match(/mailto:[^\s"')]+/i)[0] }
    : rule.link && (rule.anyHost ? readmeLinks(ctx).find((l) => rule.link.test(l.url)) : ownLink(ctx, rule.link));

  if (rule.self && claims.length) return proven(claims[0].file, 'Named in so many words.', details(claims));
  if (claims.length || link) {
    const row = claims[0];
    const url = link?.url || row?.text.match(/https?:\/\/[^\s)<>"'\]`]+/)?.[0] || (rule.mailto && row?.text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0]);
    const probes = url && rule.probe ? rule.probe({ url }) : extra.probes;
    return shown(
      row ? row.file : link.file,
      url ? 'Link or address found; not opened.' : 'A specific claim, with nothing to check it against.',
      { ...details(claims.length ? claims : [{ ...link, text: link.url }]), ...(probes ? { probes } : {}) },
    );
  }
  const words = rows.filter((r) => rule.mention.test(r.text.replace(/`[^`]*`/g, ' ')));
  return words.length
    ? said(words[0].file, 'Mentioned in passing: no specific claim and no link.', { ...details(words), ...extra })
    : missing('Nothing found.', extra);
}

const BUSINESS_CHECKS = RULES.map((rule) => ({ ...rule, check: (ctx) => readRule(rule, ctx) }));

function computeBusiness(ctx, overrides = {}) {
  return runChecks(BUSINESS_CHECKS, ctx, overrides.businessWeights || {}, overrides.businessRequired || {});
}

module.exports = { computeBusiness, BUSINESS_CHECKS };
