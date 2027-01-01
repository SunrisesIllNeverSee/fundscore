'use strict';

const { claimLines, isUnrealized, readmeLinks, visibleLines, THIRD_PARTY } = require('./evidence');

/**
 * Business: does the repo say who it is for, what is for sale, and who to talk to?
 * A positive match documents a claim; it is not independently verified.
 * A mere mention is reported without earning credit.
 */
const ownLink = (ctx, pattern) =>
  readmeLinks(ctx).find((l) => !THIRD_PARTY.test(l.host) && pattern.test(l.url));

const BUSINESS_CHECKS = [
  {
    id: 'hosted-offer', label: 'A version people can sign up for (hosted, cloud or app)', weight: 2,
    files: ['README.md'],
    mention: /\b(?:cloud|hosted|managed|saas|sign ?up)\b/i,
    claim: /\b(?:cloud|hosted|managed|enterprise)[- ](?:version|offering|service|platform|solution|instance|plan|edition)\b|\b(?:our|we offer (?:a|an)) (?:\w+ )?cloud\b|\b(?:sign up|create an account|start)\b.{0,40}\b(?:free|cloud|trial|account)\b|\bfree (?:trial|tier|plan)\b/i,
    link: /^https?:\/\/(?:app|cloud|dashboard|console|studio|platform|portal|my|login|signup|accounts?)\.[\w-]+\.\w+|\/(?:sign-?up|register|signin|login|cloud|get-started)(?:[/?#]|$)|^https?:\/\/[\w-]+\.(?:app|cloud)(?:[/?#]|$)/i,
  },
  {
    id: 'monetization-clarity', label: 'How it makes money is stated (prices, paid or enterprise version)', weight: 2,
    files: ['README.md','FUNDING.md','BUSINESS.md','PRICING.md'],
    mention: /\b(?:revenue|monetiz\w*|pricing|subscription|freemium|saas|paying|paid|business model)\b/i,
    claim: /\$\s*[1-9][\d,.]*(?:\s*\/\s*(?:mo(?:nth)?|yr|year|user|seat)|\s+per\s+(?:month|year|user|seat))|\b(?:we|our (?:company|business|product))\s+(?:charge|sell|earn|collect|generate|monetiz\w*)\b.{3,}|\b(?:revenue|business) model\s*:\s*(?:subscription|licens\w*|usage-based|transaction fees?|commission|advertising|services)\b|\b(?:commercial|enterprise|paid|pro) (?:licen[cs]e|edition|plan|version|features?|support|tier)\b|\bcontact (?:our )?sales\b/i,
    link: /\/pricing\b|\/plans(?:[/?#]|$)|\/enterprise(?:[/?#]|$)/i,
  },
  {
    id: 'contact-route', label: 'A way to reach the people behind it (their own email or a booking link)', weight: 2,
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
    files: ['README.md'],
    mention: /\b(?:customers?|users?|clients?|audience)\b/i,
    claim: /\b(?:for|helps?|lets?|enables?|allows?|used by|built for|designed for|made for|aimed at)\s+(?:\w+[ -]){0,3}(?:developers?|engineers?|teams?|companies|businesses|startups?|founders?|enterprises?|organi[sz]ations?|agencies|freelancers?|creators?|designers?|marketers?|analysts?|scientists?|researchers?|students?|teachers?|schools?|hospitals?|doctors?|clinics?|patients?|lawyers?|accountants?|retailers?|merchants?|shops?|operators?|admins?|administrators?|maintainers?|builders?|investors?|homeowners?|families|customers|owners?|makers|sellers?|product managers?)\b/i,
    allowPlan: true,
  },
  {
    id: 'market-evidence', label: 'What it replaces or competes with is named', weight: 2,
    files: ['README.md','FUNDING.md','COMPARABLES.md','MARKET.md','RESEARCH.md'],
    mention: /\b(?:tam|sam|som|market size|competitors?|comparables?|positioning|cagr|alternatives?)\b/i,
    claim: /\b(?:TAM|SAM|SOM|[Mm]arket [Ss]ize)\s*[:=]?\s*\$\s*[1-9][\d,.]*\s*(?:[kKmMbBtT]\b|million|billion|trillion)|\b[Cc]ompetitors?\s*:\s*[A-Z][\w.-]+(?:\s*,\s*[A-Z][\w.-]+)+|\b[Aa]lternatives?\s+(?:to|for)\s+(?:\w+ ){0,3}\[?[A-Z]\w+|\b(?:[Uu]nlike|[Cc]ompared (?:to|with)|[Ii]nstead of|[Rr]eplaces?)\s+(?:\w+ ){0,3}\[?[A-Z]\w+/,
  },
  {
    id: 'traction-evidence', label: 'Who uses it is named, or usage is given in numbers', weight: 2,
    files: ['README.md','FUNDING.md','METRICS.md','TRACTION.md','USERS.md','ADOPTERS.md'],
    mention: /\b(?:traction|users?|customers?|signups?|subscribers?|arr|mrr|revenue|growth|launched|deployed|testimonials?)\b/i,
    claim: /(?:^|[^\d.,-])[1-9][\d,.]*[km]?\+?\s+(?:monthly |weekly |daily )?(?:active\s+|paying\s+|registered\s+)?(?:users?|customers?|signups?|subscribers?|companies|teams|downloads)\b|\$\s*[1-9][\d,.]*\s*[kmb]?\s*(?:arr|mrr|revenue)\b|\b[1-9]\d*(?:\.\d+)?%\s+(?:month-over-month\s+|year-over-year\s+)?growth\b|\b(?:used|trusted|loved) (?:in production )?(?:by|at) (?:\w+ ){0,4}\[?[A-Z]\w+/i,
  },
];

function computeBusiness(ctx, overrides = {}) {
  const checks = BUSINESS_CHECKS.map(rule => {
    const weight = Number(overrides.businessWeights?.[rule.id] ?? rule.weight);
    if (!Number.isFinite(weight) || weight < 0) throw new Error('Invalid business weight: ' + rule.id);
    const required = Boolean(overrides.businessRequired?.[rule.id] ?? false);
    const rows = claimLines(ctx, rule.files);
    const mail = rule.mailto && visibleLines(ctx).find(r => !r.fenced && /mailto:[^\s"')]+@/i.test(r.text));
    const link = mail ? { ...mail, url: mail.text.match(/mailto:[^\s"')]+/i)[0] }
      : rule.link && (rule.anyHost ? readmeLinks(ctx).find(l => rule.link.test(l.url)) : ownLink(ctx, rule.link));
    const documented = rows.filter(row => rule.claim.test(row.text) && (rule.allowPlan || !isUnrealized(row.text)));
    const mentioned = rows.filter(row => rule.mention.test(row.text));
    const pass = Boolean(link) || documented.length > 0;
    const matches = documented.length ? documented : link ? [{ ...link, text: link.url }] : mentioned;
    const status = pass ? 'documented' : mentioned.length ? 'mentioned' : 'missing';
    return {
      id: rule.id, label: rule.label, weight, required, pass, status,
      evidence: [...new Set(matches.map(row => row.file))],
      evidenceDetails: matches.slice(0, 5).map(({file, line, text}) => ({file, line, excerpt: text.slice(0, 240)})),
      reason: pass ? 'Explicit claim or link found; not independently verified.' : mentioned.length ? 'Terms mentioned without an explicit claim or link.' : 'Nothing found.',
    };
  });
  const total = checks.reduce((s,c) => s + c.weight, 0);
  const earned = checks.reduce((s,c) => s + (c.pass ? c.weight : 0), 0);
  return { score: total > 0 ? Math.round(earned / total * 10000) / 100 : 0, checks };
}

module.exports = { computeBusiness, BUSINESS_CHECKS };
