'use strict';

const { claimLines, isUnrealized } = require('./evidence');

// A positive match documents a claim; it is not independently verified.
// A mere mention is reported without earning business-coverage credit.
const BUSINESS_CHECKS = [
  {
    id: 'monetization-clarity', label: 'How the business makes money is clearly stated', weight: 8,
    files: ['README.md','FUNDING.md','BUSINESS.md','PRICING.md'],
    mention: /\b(?:revenue|monetiz\w*|pricing|subscription|freemium|saas|paying|paid|business model)\b/i,
    claim: /\$\s*[1-9][\d,.]*(?:\s*\/\s*(?:mo(?:nth)?|yr|year|user|seat)|\s+per\s+(?:month|year|user|seat))|\b(?:we|our (?:company|business|product))\s+(?:charge|sell|earn|collect|generate|monetiz\w*)\b.{3,}|\b(?:revenue|business) model\s*:\s*(?:subscription|licens\w*|usage-based|transaction fees?|commission|advertising|services)\b/i,
  },
  {
    id: 'recession-resilience', label: 'Recession resilience signals (recurring revenue, moat, fixed costs)', weight: 6,
    files: ['README.md','FUNDING.md','RISKS.md','BUSINESS.md'],
    mention: /\b(?:recurring revenue|moat|defensib\w*|fixed costs?|overhead|diversif\w*)\b/i,
    claim: /\brecurring revenue (?:model|from|of|with)\b|\b[1-9]\d*(?:\.\d+)?%\s+(?:of (?:our )?revenue (?:is )?recurring|gross margin)\b|\b(?:our|we have)\s+(?:low fixed costs|diversified revenue streams)\b/i,
  },
  {
    id: 'pricing-power', label: 'Pricing power signals (switching costs, sticky product, CAC)', weight: 6,
    files: ['README.md','FUNDING.md','BUSINESS.md','METRICS.md'],
    mention: /\b(?:switching costs?|retention|churn|cac|ltv|pricing power|upsell|annual contracts?)\b/i,
    claim: /\b[1-9]\d*(?:\.\d+)?%\s+(?:customer\s+)?retention\b|\b(?:cac|ltv|payback)\s*[:=]?\s*\$\s*[1-9][\d,.]*|\b(?:our|we have)\s+(?:annual contracts?|multi-year contracts?)\b/i,
  },
  {
    id: 'tech-enabled-margins', label: 'Tech-enabled margin signals (automation, API, scale)', weight: 5,
    files: ['README.md','FUNDING.md','BUSINESS.md','METRICS.md'],
    mention: /\b(?:automat\w*|api|scale|efficiency|margin|ai|llm|self-serve)\b/i,
    claim: /\b[1-9]\d*(?:\.\d+)?%\s+(?:gross margin|cost reduction|lower (?:operating )?costs?)\b|\b(?:we|our (?:product|system))\s+automat\w*\b.{3,100}\b(?:reduces?|saves?|cuts?)\b.{0,50}\b(?:costs?|hours?|time)\b/i,
  },
  {
    id: 'contingency-depth', label: 'Contingency / downside planning (scenario planning, risk mitigation)', weight: 4,
    files: ['RISKS.md','ROADMAP.md','FUNDING.md','README.md'],
    mention: /\b(?:scenario|downside|fallback|contingenc\w*|mitigat\w*|runway|burn rate|cash flow|break-even)\b/i,
    claim: /\brunway\s*[:=]?\s*[1-9]\d*(?:\.\d+)?\s+months?\b|\b(?:contingency|fallback|mitigation)\s*:\s*(?:pivot|switch|reduce|cut|migrate|restore|replace|pause|retain|use|maintain|cap|diversify)\b.{3,}|\bif\b.{3,80}\b(?:fails?|declines?|shuts down)\b.{0,30}\b(?:we|then)\s+(?:will\s+)?(?:switch|reduce|cut|restore|pivot|migrate|pause)\b/i,
    allowPlan: true,
  },
  {
    id: 'market-evidence', label: 'Market evidence (market size, competitors, positioning)', weight: 6,
    files: ['README.md','FUNDING.md','COMPARABLES.md','MARKET.md','RESEARCH.md'],
    mention: /\b(?:tam|sam|som|market size|competitors?|comparables?|positioning|cagr|market evidence)\b/i,
    claim: /\b(?:tam|sam|som|market size)\s*[:=]?\s*\$\s*[1-9][\d,.]*\s*(?:[kmb]\b|million|billion|trillion)|\bcompetitors?\s*:\s*[A-Z][\w.-]+(?:\s*,\s*[A-Z][\w.-]+)+/i,
  },
  {
    id: 'traction-evidence', label: 'Traction evidence (users, revenue, growth metrics)', weight: 7,
    files: ['README.md','FUNDING.md','METRICS.md','TRACTION.md'],
    mention: /\b(?:traction|users?|customers?|signups?|subscribers?|arr|mrr|revenue|growth|launched|deployed|testimonials?)\b/i,
    claim: /(?:^|[^\d.,-])[1-9][\d,]*\s+(?:active\s+|paying\s+|registered\s+)?(?:users?|customers?|signups?|subscribers?)\b|\$\s*[1-9][\d,.]*\s*[kmb]?\s*(?:arr|mrr|revenue)\b|\b[1-9]\d*(?:\.\d+)?%\s+(?:month-over-month\s+|year-over-year\s+)?growth\b/i,
  },
];

function computeBusiness(ctx, overrides = {}) {
  const checks = BUSINESS_CHECKS.map(rule => {
    const weight = Number(overrides.businessWeights?.[rule.id] ?? rule.weight);
    if (!Number.isFinite(weight) || weight < 0) throw new Error('Invalid business weight: ' + rule.id);
    const required = Boolean(overrides.businessRequired?.[rule.id] ?? false);
    const rows = claimLines(ctx, rule.files);
    const documented = rows.filter(row => rule.claim.test(row.text) && (rule.allowPlan || !isUnrealized(row.text)));
    const mentioned = rows.filter(row => rule.mention.test(row.text));
    const matches = documented.length ? documented : mentioned;
    const pass = documented.length > 0;
    const status = pass ? 'documented' : mentioned.length ? 'mentioned' : 'missing';
    return {
      id: rule.id, label: rule.label, weight, required, pass, status,
      evidence: [...new Set(matches.map(row => row.file))],
      evidenceDetails: matches.slice(0, 5).map(({file, line, text}) => ({file, line, excerpt: text.slice(0, 240)})),
      reason: pass ? 'Explicit claim detected; not independently verified.' : mentioned.length ? 'Terms mentioned without a qualifying explicit claim.' : 'No qualifying business claim detected.',
    };
  });
  const total = checks.reduce((s,c) => s + c.weight, 0);
  const earned = checks.reduce((s,c) => s + (c.pass ? c.weight : 0), 0);
  return { score: total > 0 ? Math.round(earned / total * 10000) / 100 : 0, checks };
}

module.exports = { computeBusiness, BUSINESS_CHECKS };
