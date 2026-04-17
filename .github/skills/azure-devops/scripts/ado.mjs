#!/usr/bin/env node
// @ts-check
/**
 * Azure DevOps REST-API wrapper. Replaces @azure-devops/mcp.
 * Invoked via `npm run ado -- <subcommand> [args...]`.
 * Zero runtime deps (Node 20+ global fetch).
 */

import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Buffer } from 'node:buffer';
import process from 'node:process';

// ─── Errors (declared first — referenced during module-init) ──────────────

class AdoError extends Error {
  /** @param {string} msg @param {number} [status] */
  constructor(msg, status) {
    super(msg);
    this.name = 'AdoError';
    this.status = status;
  }
}

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
// .github/skills/azure-devops/scripts/ado.mjs → repo root is 4 levels up
const REPO_ROOT = resolve(SCRIPT_DIR, '..', '..', '..', '..');

loadEnvLocal(resolve(REPO_ROOT, '.env.local'));

const argv = parseArgs(process.argv.slice(2));

// CFG is lazily resolved so `help` works without env vars. Commands that hit
// the API call getCfg() and receive a validated config (or a clear error).
/** @type {ReturnType<typeof resolveConfig> | null} */
let CFG = null;
function getCfg() {
  if (CFG === null) CFG = resolveConfig();
  return CFG;
}

try {
  await dispatch(argv);
} catch (err) {
  printError(err);
  process.exit(1);
}

// ─── Dispatch ──────────────────────────────────────────────────────────────

/** @param {ReturnType<typeof parseArgs>} a */
async function dispatch(a) {
  const cmd = a.positional[0];
  switch (cmd) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      return printHelp();
    case 'whoami':
      return printJson(await whoami(), a);
    case 'get-work-item':
      return printJson(await getWorkItem(a.positional[1], a.flags.fields), a);
    case 'list-test-plans':
      return printJson(await listTestPlans(), a);
    case 'list-test-suites':
      return printJson(await listTestSuites(planId(a)), a);
    case 'list-test-cases':
      return printJson(await listTestCases(planId(a), suiteId(a)), a);
    case 'search-workitems':
      return printJson(
        await searchWorkItems(a.positional[1], {
          type: a.flags.type ?? 'Test Case',
          top: Number(a.flags.top ?? 10),
        }),
        a,
      );
    case 'test-results-from-build':
      return printJson(await testResultsFromBuild(a.positional[1]), a);
    default:
      throw usage(`Unknown subcommand: ${cmd}`);
  }
}

// ─── Subcommand implementations ────────────────────────────────────────────

async function whoami() {
  const cfg = getCfg();
  const data = await adoGet(
    `https://dev.azure.com/${cfg.org}/_apis/connectionData`,
    { apiVersion: cfg.apiVersion },
  );
  return {
    org: cfg.org,
    project: cfg.project,
    apiVersion: cfg.apiVersion,
    defaultPlanId: cfg.defaultPlanId ?? null,
    defaultSuiteId: cfg.defaultSuiteId ?? null,
    authenticatedUser: data?.authenticatedUser?.providerDisplayName ?? null,
    authenticatedUserId: data?.authenticatedUser?.id ?? null,
  };
}

/**
 * @param {string | undefined} id
 * @param {string | undefined} fieldsCsv
 */
async function getWorkItem(id, fieldsCsv) {
  if (!id) throw usage('get-work-item requires a work-item ID');
  const qs = new URLSearchParams();
  if (fieldsCsv) qs.set('fields', fieldsCsv);
  else qs.set('$expand', 'all');
  const url = `${projectBase()}/_apis/wit/workitems/${encodeURIComponent(id)}?${qs.toString()}`;
  const data = await adoGet(url);

  // Parse test-case steps if present
  const stepsXml = data?.fields?.['Microsoft.VSTS.TCM.Steps'];
  if (typeof stepsXml === 'string' && stepsXml.length > 0) {
    data.stepsParsed = parseTestSteps(stepsXml);
  }
  return data;
}

async function listTestPlans() {
  const data = await adoGet(`${projectBase()}/_apis/testplan/plans`);
  return (data?.value ?? []).map(summarizeTestPlan);
}

/** @param {string | number} plan */
async function listTestSuites(plan) {
  const url = `${projectBase()}/_apis/testplan/Plans/${encodeURIComponent(String(plan))}/suites`;
  const data = await adoGet(url);
  return (data?.value ?? []).map(summarizeTestSuite);
}

/**
 * @param {string | number} plan
 * @param {string | number} suite
 */
async function listTestCases(plan, suite) {
  const url = `${projectBase()}/_apis/testplan/Plans/${encodeURIComponent(String(plan))}/Suites/${encodeURIComponent(String(suite))}/TestCase`;
  const data = await adoGet(url);
  return (data?.value ?? []).map(summarizeTestCaseRef);
}

/**
 * Search via WIQL + workitemsbatch on dev.azure.com (no almsearch subdomain).
 * Two-step: (1) WIQL returns matching IDs, (2) batch hydrates title/state/area.
 * @param {string | undefined} query
 * @param {{ type: string; top: number }} opts
 */
async function searchWorkItems(query, opts) {
  if (!query) throw usage('search-workitems requires a query string');
  // WIQL uses single-quoted strings; double any apostrophes to escape.
  const q = query.replace(/'/g, "''");
  const typeClause = opts.type
    ? `AND [System.WorkItemType] = '${opts.type.replace(/'/g, "''")}'`
    : '';
  const wiql = [
    'SELECT [System.Id] FROM workitems',
    `WHERE [System.TeamProject] = @project ${typeClause}`,
    `AND ([System.Title] CONTAINS '${q}' OR [System.Description] CONTAINS '${q}')`,
    'ORDER BY [System.ChangedDate] DESC',
  ].join(' ');

  const wiqlUrl = `${projectBase()}/_apis/wit/wiql?$top=${opts.top}`;
  const wiqlRes = await adoRequest('POST', wiqlUrl, { body: { query: wiql } });
  const ids = (wiqlRes?.workItems ?? []).map((w) => w.id).filter(Boolean);
  if (ids.length === 0) return [];

  const batchUrl = `${projectBase()}/_apis/wit/workitemsbatch`;
  const batchRes = await adoRequest('POST', batchUrl, {
    body: {
      ids,
      fields: [
        'System.Id',
        'System.WorkItemType',
        'System.Title',
        'System.State',
        'System.AreaPath',
      ],
    },
  });
  return (batchRes?.value ?? []).map((w) => ({
    id: w.id,
    workItemType: w.fields?.['System.WorkItemType'],
    title: w.fields?.['System.Title'],
    state: w.fields?.['System.State'],
    areaPath: w.fields?.['System.AreaPath'],
  }));
}

/** @param {string | undefined} buildId */
async function testResultsFromBuild(buildId) {
  if (!buildId) throw usage('test-results-from-build requires a build ID');
  const url = `${projectBase()}/_apis/test/runs?buildIds=${encodeURIComponent(buildId)}`;
  const runs = await adoGet(url);
  const runSummaries = runs?.value ?? [];
  const detailed = await Promise.all(
    runSummaries.map(async (run) => {
      const resultsUrl = `${projectBase()}/_apis/test/Runs/${run.id}/results`;
      const results = await adoGet(resultsUrl).catch(() => ({ value: [] }));
      return {
        runId: run.id,
        name: run.name,
        state: run.state,
        totalTests: run.totalTests,
        passedTests: run.passedTests,
        incompleteTests: run.incompleteTests,
        unanalyzedTests: run.unanalyzedTests,
        results: (results?.value ?? []).map((r) => ({
          id: r.id,
          testCaseTitle: r.testCaseTitle,
          outcome: r.outcome,
          durationInMs: r.durationInMs,
          failureType: r.failureType,
          errorMessage: r.errorMessage,
          automatedTestName: r.automatedTestName,
        })),
      };
    }),
  );
  return detailed;
}

// ─── HTTP helpers ──────────────────────────────────────────────────────────

/**
 * @param {string} url
 * @param {{ apiVersion?: string }} [opts]
 */
async function adoGet(url, opts = {}) {
  return adoRequest('GET', url, opts);
}

/**
 * @param {string} method
 * @param {string} url
 * @param {{ body?: unknown; apiVersion?: string }} [opts]
 */
async function adoRequest(method, url, opts = {}) {
  const cfg = getCfg();
  const version = opts.apiVersion ?? cfg.apiVersion;
  const finalUrl = url.includes('api-version=')
    ? url
    : url + (url.includes('?') ? '&' : '?') + `api-version=${version}`;

  const headers = {
    Accept: 'application/json',
    Authorization: `Basic ${Buffer.from(`:${cfg.pat}`).toString('base64')}`,
  };
  /** @type {RequestInit} */
  const init = { method, headers };
  if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(opts.body);
  }

  const res = await fetch(finalUrl, init);
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    const redactedUrl = finalUrl.replace(/(pat|token)=[^&]+/gi, '$1=***');
    throw new AdoError(
      `ADO ${method} ${res.status} ${res.statusText} — ${redactedUrl}\n${truncate(text, 800)}`,
      res.status,
    );
  }
  // Some endpoints (204 No Content) return empty
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/json')) return null;
  return res.json();
}

// ─── Test-step parser ──────────────────────────────────────────────────────

/**
 * ADO stores test-case steps as XML-in-HTML. We extract each <step> block
 * and its two <parameterizedString> children (action + expected), strip tags,
 * decode entities, and return a clean [{ n, action, expected }] list.
 * @param {string} xml
 */
function parseTestSteps(xml) {
  const steps = [];
  const stepRe = /<step\b[^>]*>([\s\S]*?)<\/step>/gi;
  let m;
  let n = 0;
  while ((m = stepRe.exec(xml)) !== null) {
    n += 1;
    const inner = m[1];
    const strings = [...inner.matchAll(/<parameterizedString\b[^>]*>([\s\S]*?)<\/parameterizedString>/gi)].map((x) =>
      htmlToText(decodeEntities(x[1])),
    );
    steps.push({
      n,
      action: strings[0] ?? '',
      expected: strings[1] ?? '',
    });
  }
  return steps;
}

/** @param {string} s */
function decodeEntities(s) {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

/** @param {string} s */
function htmlToText(s) {
  return s
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.trim())
    .filter((line, idx, arr) => !(line === '' && arr[idx - 1] === ''))
    .join('\n')
    .trim();
}

// ─── Summarizers (trim ADO's verbose shapes) ───────────────────────────────

function summarizeTestPlan(p) {
  return {
    id: p.id,
    name: p.name,
    state: p.state,
    areaPath: p.areaPath,
    iteration: p.iteration,
    rootSuiteId: p.rootSuite?.id,
  };
}

function summarizeTestSuite(s) {
  return {
    id: s.id,
    name: s.name,
    suiteType: s.suiteType,
    parentSuiteId: s.parentSuite?.id ?? null,
    testCaseCount: s.testCaseCount,
    inheritDefaultConfigurations: s.inheritDefaultConfigurations,
  };
}

function summarizeTestCaseRef(c) {
  const wi = c.workItem ?? {};
  const fields = Array.isArray(wi.workItemFields)
    ? Object.fromEntries(wi.workItemFields.flatMap((f) => Object.entries(f)))
    : {};
  return {
    testCaseId: wi.id ?? c.testCase?.id,
    title: wi.name ?? fields['System.Title'],
    state: fields['System.State'],
    assignedTo: fields['System.AssignedTo'],
    priority: fields['Microsoft.VSTS.Common.Priority'],
    pointAssignments: c.pointAssignments?.length ?? 0,
  };
}

// ─── Config + env loading ──────────────────────────────────────────────────

function resolveConfig() {
  const org = process.env.AZURE_DEVOPS_ORG;
  const project = process.env.AZURE_DEVOPS_PROJECT;
  const pat = process.env.AZURE_DEVOPS_PAT;
  const apiVersion = process.env.AZURE_DEVOPS_API_VERSION ?? '7.1';
  const defaultPlanId = process.env.AZURE_DEVOPS_DEFAULT_PLAN_ID;
  const defaultSuiteId = process.env.AZURE_DEVOPS_DEFAULT_SUITE_ID;
  if (!org || !project || !pat) {
    throw new AdoError(
      [
        'Missing required env vars. Set in .env.local (gitignored) or shell:',
        '  AZURE_DEVOPS_ORG       (current: ' + (org ?? '✗ unset') + ')',
        '  AZURE_DEVOPS_PROJECT   (current: ' + (project ?? '✗ unset') + ')',
        '  AZURE_DEVOPS_PAT       (current: ' + (pat ? '✓ set' : '✗ unset') + ')',
        '',
        'See .env.example for the full list.',
      ].join('\n'),
    );
  }
  return { org, project, pat, apiVersion, defaultPlanId, defaultSuiteId };
}

function projectBase() {
  const cfg = getCfg();
  return `https://dev.azure.com/${cfg.org}/${encodeURIComponent(cfg.project)}`;
}

/** @param {ReturnType<typeof parseArgs>} a */
function planId(a) {
  const v = a.flags.plan ?? getCfg().defaultPlanId;
  if (!v) throw usage('--plan <id> is required (or set AZURE_DEVOPS_DEFAULT_PLAN_ID)');
  return v;
}
/** @param {ReturnType<typeof parseArgs>} a */
function suiteId(a) {
  const v = a.flags.suite ?? getCfg().defaultSuiteId;
  if (!v) throw usage('--suite <id> is required (or set AZURE_DEVOPS_DEFAULT_SUITE_ID)');
  return v;
}

/**
 * Minimal dotenv loader (no deps). Supports KEY=value and KEY="value with spaces".
 * Lines starting with # are comments. Does not override already-set env vars.
 * @param {string} path
 */
function loadEnvLocal(path) {
  if (!existsSync(path)) return;
  let raw;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = val;
  }
}

// ─── Args parser ───────────────────────────────────────────────────────────

/** @param {string[]} argv */
function parseArgs(argv) {
  /** @type {string[]} */
  const positional = [];
  /** @type {Record<string, string | boolean>} */
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok.startsWith('--')) {
      const key = tok.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        flags[key] = true;
      } else {
        flags[key] = next;
        i += 1;
      }
    } else {
      positional.push(tok);
    }
  }
  return { positional, flags };
}

// ─── Output ────────────────────────────────────────────────────────────────

/** @param {unknown} data @param {ReturnType<typeof parseArgs>} a */
function printJson(data, a) {
  const indent = a.flags.pretty ? 2 : 0;
  process.stdout.write(JSON.stringify(data, null, indent) + '\n');
}

function printHelp() {
  process.stdout.write(
    [
      'azure-devops CLI — wraps the ADO REST API (replaces @azure-devops/mcp).',
      '',
      'Usage:  npm run ado -- <subcommand> [args...]',
      '',
      'Subcommands:',
      '  whoami                                        Verify auth + show resolved config',
      '  get-work-item <id> [--fields csv]             Fetch a work item (+ parsed steps for Test Cases)',
      '  list-test-plans                               List test plans in the project',
      '  list-test-suites --plan <id>                  List suites under a plan',
      '  list-test-cases --plan <id> --suite <id>      List cases under a suite',
      '  search-workitems "<query>" [--type T] [--top N]  Work-item search (default type: "Test Case")',
      '  test-results-from-build <buildId>             Fetch test results for a build',
      '',
      'Flags:',
      '  --pretty                                      Pretty-print JSON output',
      '  --plan, --suite                               Override AZURE_DEVOPS_DEFAULT_PLAN_ID/_SUITE_ID',
      '',
      'Env (read from .env.local or shell):',
      '  AZURE_DEVOPS_ORG, AZURE_DEVOPS_PROJECT, AZURE_DEVOPS_PAT (required)',
      '  AZURE_DEVOPS_DEFAULT_PLAN_ID, AZURE_DEVOPS_DEFAULT_SUITE_ID, AZURE_DEVOPS_API_VERSION (optional)',
      '',
    ].join('\n'),
  );
}

// ─── Errors ────────────────────────────────────────────────────────────────

/** @param {string} msg */
function usage(msg) {
  return new AdoError(msg + '\n\nRun `npm run ado -- help` for usage.');
}

/** @param {unknown} err */
function printError(err) {
  const msg = err instanceof Error ? err.message : String(err);
  process.stderr.write(msg + '\n');
}

/** @param {string} s @param {number} max */
function truncate(s, max) {
  return s.length <= max ? s : s.slice(0, max) + '… [truncated]';
}
