'use strict';

/**
 * fundscore MCP server — exposes the scoring engine as MCP tools
 * for AI agents (Claude Code, Cursor, Windsurf, etc.).
 *
 * Three tools:
 *   score_repo    — score a repo, return agent-optimized report
 *   get_fix_plan  — what proof is missing, and a scaffold plan for docs
 *   apply_fixes   — create template files for missing docs (dryRun supported)
 *
 * The score_repo tool auto-saves a snapshot to .fundscore-history/
 * on every call (configurable via .fundscore.yml: history.autoSave).
 * This passively builds the score trajectory — the moat.
 */

const path = require('path');
const fs = require('fs');
const { Server } = require('@modelcontextprotocol/sdk/server/index.js');
const {
  StdioServerTransport,
} = require('@modelcontextprotocol/sdk/server/stdio.js');
const {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ErrorCode,
} = require('@modelcontextprotocol/sdk/types.js');

const { score, scoreVerified } = require('../core/index');
const { getFixPlan } = require('../core/templates');
const { bodyWords } = require('../core/substance');

// --- Tool definitions ---

const VERIFY = {
  type: 'boolean',
  description:
    'If true, also open the links the repo gives as proof and ask GitHub and the package registries about it. Sends web requests to public addresses only. Without it nothing leaves the machine. Default: false.',
  default: false,
};

const TOOLS = [
  {
    name: 'score_repo',
    description: [
      'Score a GitHub repository for investor readiness (0-100 scale).',
      'Returns three part scores (product and trust, team and momentum, business),',
      'a round-specific gap analysis, the proof that is missing with score deltas, and missing checks.',
      'A claim earns a third of a check, something to look at earns two thirds, and only proof earns it all.',
      'The score is a snapshot of repo-readiness signals, not a business valuation.',
      'Auto-saves a snapshot to .fundscore-history/ to build score trajectory over time.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        repoPath: {
          type: 'string',
          description:
            'Absolute or relative path to the repository root. Defaults to current working directory.',
        },
        verify: VERIFY,
      },
    },
  },
  {
    name: 'get_fix_plan',
    description: [
      'Improve the score: list the proof each check still lacks and the points it would add, biggest gain first.',
      'Also returns the list of template files that would be created (ROADMAP.md, SECURITY.md, CONTRIBUTING.md, CHANGELOG.md),',
      'which checks each file would fix, and the score delta for each fix.',
      'Read-only — does not write any files.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        repoPath: {
          type: 'string',
          description:
            'Absolute or relative path to the repository root. Defaults to current working directory.',
        },
        verify: VERIFY,
      },
    },
  },
  {
    name: 'apply_fixes',
    description: [
      'Create template files for missing investor-readiness docs.',
      'Generates scaffold templates (ROADMAP.md, SECURITY.md, CONTRIBUTING.md, CHANGELOG.md)',
      'that the founder can fill in. Use dryRun=true to preview without writing.',
      'Never overwrites a file that has text in it; force=true replaces empty ones.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {
        repoPath: {
          type: 'string',
          description:
            'Absolute or relative path to the repository root. Defaults to current working directory.',
        },
        dryRun: {
          type: 'boolean',
          description:
            'If true, return what would be created without writing any files. Default: true.',
          default: true,
        },
        force: {
          type: 'boolean',
          description: 'If true, overwrite existing files. Default: false.',
          default: false,
        },
      },
    },
  },
];

// --- Helpers ---

function resolveRepoPath(repoPath) {
  return path.resolve(repoPath || process.cwd());
}

/**
 * Auto-save a score snapshot to .fundscore-history/.
 * Configurable via .fundscore.yml: history.autoSave (default: true).
 */
function autoSaveSnapshot(repoRoot, report) {
  try {
    const { loadOverrides } = require('../core/loader');
    const overrides = loadOverrides(repoRoot);
    const autoSave = overrides?.history?.autoSave !== false; // default true
    if (!autoSave) return false;

    const historyDir = path.join(repoRoot, '.fundscore-history');
    fs.mkdirSync(historyDir, { recursive: true });
    const ts = new Date().toISOString().replace(/[:.]/g, '-');
    const historyFile = path.join(historyDir, `fundscore-${ts}.json`);
    fs.writeFileSync(historyFile, JSON.stringify(report, null, 2));
    return true;
  } catch {
    return false;
  }
}

const describeImprovement = (f) => ({
  id: f.id,
  label: f.label,
  level: f.level,
  delta: f.delta,
  reason: f.reason,
  proof: f.verifiable ? 'The proof may already be there: call again with verify=true.' : f.proof,
  actionable: f.actionable,
});

/**
 * Build an agent-optimized report from the full score() output.
 * Structured for agents to weave into natural language.
 */
function buildAgentReport(report) {
  const {
    scores,
    lens,
    lensReport,
    coverage,
    momentum,
    business,
    fixDeltas,
    status,
    thresholds,
  } = report;

  const missingChecks = [...coverage.checks, ...momentum.checks, ...business.checks]
    .filter((c) => c.credit < 1 && c.status !== 'not_applicable' && c.weight > 0)
    .map((c) => ({
      id: c.id,
      label: c.label,
      dimension: coverage.checks.includes(c) ? 'artifacts' : momentum.checks.includes(c) ? 'momentum' : 'business',
      reason: c.reason,
      status: c.status,
      level: c.level,
      credit: c.credit,
      evidence: c.evidence,
      evidenceDetails: c.evidenceDetails,
    }));

  const roundMissing = lensReport
    ? {
        required: lensReport.missing
          .filter((m) => m.category === 'required')
          .map((m) => m.id),
        expected: lensReport.missing
          .filter((m) => m.category === 'expected')
          .map((m) => m.id),
        bonus: lensReport.missing
          .filter((m) => m.category === 'bonus')
          .map((m) => m.id),
      }
    : null;

  return {
    scoringVersion: report.scoringVersion,
    overallScore: scores.overallScore,
    status,
    product: report.product,
    scale: '0-100',
    thresholds,
    asterisk:
      'Snapshot of repo-readiness signals, not a business valuation. The score reflects what your repo communicates, not what your business is.',
    dimensions: {
      artifacts: {
        score: scores.artifactsScore,
        passed: coverage.checks.filter((c) => c.pass).length,
        total: coverage.checks.length,
      },
      business: {
        score: scores.businessScore,
        passed: business.checks.filter((c) => c.pass).length,
        total: business.checks.length,
      },
      momentum: {
        score: scores.momentumScore,
        passed: momentum.checks.filter((c) => c.pass).length,
        total: momentum.checks.length,
      },
    },
    round: lensReport
      ? {
          inferred: lens.round,
          label: lensReport.round,
          checkSize: lens.checkSize,
          illustrativeRoundRange: lensReport.checkSize,
          requiredComplete: lensReport.requiredComplete,
          roundScore: lensReport.roundScore,
          description: lensReport.description,
          missingRequired: roundMissing.required,
          missingExpected: roundMissing.expected,
          missingBonus: roundMissing.bonus,
        }
      : null,
    lens: {
      round: lens.round,
      checkSize: lens.checkSize,
      teamMode: lens.teamMode,
      naics: lens.naics,
      confidence: lens.confidence,
    },
    topFixes: [...(fixDeltas || [])].sort((a, b) => Number(b.actionable !== false) - Number(a.actionable !== false)).slice(0, 10).map(describeImprovement),
    verification: report.verification,
    notices: report.notices || [],
    evidenceChecks: business.checks.map(c => ({id: c.id, status: c.status, level: c.level, evidenceDetails: c.evidenceDetails})),
    missingChecks,
    snapshotSaved: false, // updated by caller
  };
}

// --- Tool handlers ---

async function handleScoreRepo(args) {
  const repoRoot = resolveRepoPath(args?.repoPath);
  const report = args?.verify === true ? await scoreVerified(repoRoot) : score(repoRoot);
  const snapshotSaved = autoSaveSnapshot(repoRoot, report);
  const agentReport = buildAgentReport(report);
  agentReport.snapshotSaved = snapshotSaved;
  return agentReport;
}

async function handleGetFixPlan(args) {
  const repoRoot = resolveRepoPath(args?.repoPath);
  const report = args?.verify === true ? await scoreVerified(repoRoot) : score(repoRoot);
  const allChecks = [...report.coverage.checks, ...report.momentum.checks, ...report.business.checks];
  const missing = allChecks.filter((c) => !c.pass);
  const fixPlan = getFixPlan(missing);

  return {
    repoPath: repoRoot,
    currentScore: report.scores.overallScore,
    verification: report.verification,
    notices: report.notices,
    // What proof each check still lacks, biggest gain first.
    improvements: report.fixDeltas.map(describeImprovement),
    files: fixPlan.map((item) => ({
      file: item.file,
      fixes: item.checks,
      // Include the score deltas for the checks this file fixes
      scoreDeltas: item.checks.map((id) => {
        const fd = report.fixDeltas.find((f) => f.id === id);
        return fd
          ? { id, delta: fd.delta, label: fd.label }
          : { id, delta: 0, label: '' };
      }),
    })),
    totalPotentialGain: fixPlan.reduce((sum, item) => {
      return (
        sum +
        item.checks.reduce((s, id) => {
          const fd = report.fixDeltas.find((f) => f.id === id);
          return s + (fd?.delta || 0);
        }, 0)
      );
    }, 0),
    note: 'Read-only. Use apply_fixes to create the files.',
  };
}

function handleApplyFixes(args) {
  const repoRoot = resolveRepoPath(args?.repoPath);
  const dryRun = args?.dryRun !== false; // default: true
  const force = args?.force === true;

  const report = score(repoRoot);
  const allChecks = [...report.coverage.checks, ...report.momentum.checks, ...report.business.checks];
  const missing = allChecks.filter((c) => !c.pass);
  const fixPlan = getFixPlan(missing);

  if (fixPlan.length === 0) {
    return {
      repoPath: repoRoot,
      dryRun,
      message: 'Nothing to scaffold. All templateable checks are passing.',
      files: [],
    };
  }

  if (dryRun) {
    return {
      repoPath: repoRoot,
      dryRun: true,
      message:
        'Dry run — no files written. Set dryRun=false to create the files.',
      files: fixPlan.map((item) => ({
        file: item.file,
        fixes: item.checks,
        preview:
          item.template(repoRoot).split('\n').slice(0, 10).join('\n') + '\n...',
      })),
    };
  }

  // Write files
  const results = [];
  let written = 0;
  let skipped = 0;

  for (const item of fixPlan) {
    const fullPath = path.join(repoRoot, item.file);
    if (fs.existsSync(fullPath) && !force) {
      results.push({
        file: item.file,
        status: 'skipped',
        reason: 'already exists (use force=true to replace it if empty)',
      });
      skipped++;
      continue;
    }
    if (
      fs.existsSync(fullPath) &&
      bodyWords(fs.readFileSync(fullPath, 'utf8')).length > 0
    ) {
      results.push({
        file: item.file,
        status: 'skipped',
        reason: 'has text in it; add to it instead (force only replaces empty files)',
      });
      skipped++;
      continue;
    }
    const content = item.template(repoRoot);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, content);
    results.push({ file: item.file, status: 'created', fixes: item.checks });
    written++;
  }

  // Re-score to show the new score
  const newReport = score(repoRoot);
  const scoreDelta = newReport.scores.overallScore - report.scores.overallScore;

  return {
    repoPath: repoRoot,
    dryRun: false,
    written,
    skipped,
    files: results,
    previousScore: report.scores.overallScore,
    newScore: newReport.scores.overallScore,
    scoreDelta: Math.round(scoreDelta * 100) / 100,
    message: `Created ${written} file(s), skipped ${skipped}. Score ${report.scores.overallScore} → ${newReport.scores.overallScore} (${scoreDelta >= 0 ? '+' : ''}${scoreDelta.toFixed(2)} pts). Edit the templates and re-run score_repo to see the full impact.`,
  };
}

// --- Tool dispatcher ---

function callTool(name, args) {
  switch (name) {
    case 'score_repo':
      return handleScoreRepo(args);
    case 'get_fix_plan':
      return handleGetFixPlan(args);
    case 'apply_fixes':
      return handleApplyFixes(args);
    default:
      throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${name}`);
  }
}

// --- Server startup ---

function serverVersion() {
  try {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8'),
    );
    return pkg.version || '0.0.0';
  } catch {
    return '0.0.0';
  }
}

async function startMcpServer() {
  const server = new Server(
    { name: 'fundscore', version: serverVersion() },
    { capabilities: { tools: {} } },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: TOOLS,
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req) => {
    const toolName = req.params.name;
    if (!TOOLS.some((t) => t.name === toolName)) {
      throw new McpError(ErrorCode.InvalidParams, `Unknown tool: ${toolName}`);
    }
    try {
      const out = await callTool(toolName, req.params.arguments);
      return {
        content: [{ type: 'text', text: JSON.stringify(out, null, 2) }],
      };
    } catch (e) {
      return {
        content: [{ type: 'text', text: `Error: ${e.message}` }],
        isError: true,
      };
    }
  });

  await server.connect(new StdioServerTransport());
}

module.exports = { startMcpServer, TOOLS, callTool, buildAgentReport };
