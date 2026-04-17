---
name: azure-devops
description: Fetch Azure DevOps Test Plan data (test plans, suites, test cases, work items) and work-item search results via the ADO REST API. Use this skill whenever an agent or prompt needs to pull a test case by ID, list a suite, search work items, or fetch a build's test results. Requires AZURE_DEVOPS_ORG, AZURE_DEVOPS_PROJECT, and AZURE_DEVOPS_PAT env vars (loaded from .env.local by the bundled script).
argument-hint: '<subcommand> [args...]'
user-invocable: true
disable-model-invocation: false
---

# Azure DevOps Skill

Wraps the ADO REST API (`https://dev.azure.com/{org}/{project}/_apis/...`) in a
zero-dependency Node 20 CLI at [`scripts/ado.mjs`](./scripts/ado.mjs). Replaces
the `@azure-devops/mcp` MCP server — no MCP runtime required.

All subcommands output JSON on stdout by default (pipeable to `jq`) and human-
readable errors on stderr. Add `--pretty` for indented JSON when debugging.

## When to use

| Need                                         | Subcommand                                  |
|---------------------------------------------|---------------------------------------------|
| Get a test case (or any work item) by ID    | `get-work-item <id>`                        |
| List test plans in the project              | `list-test-plans`                           |
| List suites under a plan                    | `list-test-suites --plan <id>`              |
| List cases under a suite                    | `list-test-cases --plan <id> --suite <id>`  |
| Find candidate cases by free-text search    | `search-workitems "<query>"`                |
| Get test results for a specific CI build    | `test-results-from-build <buildId>`         |
| Show resolved config + auth health          | `whoami`                                    |

## Configuration

The script auto-loads `.env.local` from the repo root on startup. Shell-set env
vars always win over `.env.local`. See [`.env.example`](../../../.env.example)
for the full list.

Required:
- `AZURE_DEVOPS_ORG` — organization slug (e.g. `contoso` from `https://dev.azure.com/contoso`)
- `AZURE_DEVOPS_PROJECT` — default project name
- `AZURE_DEVOPS_PAT` — Personal Access Token with **Read** scope on Work Items and Test Management

Optional (used as defaults when CLI flags are omitted):
- `AZURE_DEVOPS_DEFAULT_PLAN_ID`
- `AZURE_DEVOPS_DEFAULT_SUITE_ID`
- `AZURE_DEVOPS_API_VERSION` — defaults to `7.1`

## Invocation

Prefer the npm script (identical on Windows PowerShell, cmd, Git Bash, macOS zsh):

```bash
npm run ado -- <subcommand> [args...]
```

Direct node invocation also works:

```bash
node .github/skills/azure-devops/scripts/ado.mjs <subcommand> [args...]
```

## Subcommand reference

### `get-work-item <id> [--fields <csv>]`

Fetches a single work item with expanded fields. For test cases, steps are
returned under `Microsoft.VSTS.TCM.Steps` (HTML-in-XML) and auto-parsed into a
`stepsParsed` array with `{ action, expected }` pairs.

```bash
npm run ado -- get-work-item 12345
npm run ado -- get-work-item 12345 --fields System.Title,System.State
```

### `list-test-plans`

Lists all test plans in the configured project.

```bash
npm run ado -- list-test-plans
```

### `list-test-suites --plan <planId>`

Lists suites under a plan. `--plan` falls back to `AZURE_DEVOPS_DEFAULT_PLAN_ID`.

```bash
npm run ado -- list-test-suites --plan 42
```

### `list-test-cases --plan <planId> --suite <suiteId>`

Lists cases under a suite. Each result includes the case's `workItem` summary
(ID, title, state). Pair with `get-work-item` for full detail + parsed steps.
Both flags fall back to `AZURE_DEVOPS_DEFAULT_PLAN_ID` / `_SUITE_ID`.

```bash
npm run ado -- list-test-cases --plan 42 --suite 108
```

### `search-workitems "<query>" [--type "Test Case"] [--top 10]`

Runs a **WIQL** `CONTAINS` search against Title + Description on `dev.azure.com`
(no separate search subdomain). Two-step under the hood — WIQL returns IDs,
then `workitemsbatch` hydrates fields in one request. Default `--type` is
`Test Case`; pass an empty string (`--type ""`) to search all work-item types.

```bash
npm run ado -- search-workitems "checkout flow" --top 5
```

### `test-results-from-build <buildId>`

Fetches test results associated with a CI build. Keys on the `@TC<id>` tag in
spec titles so coverage reports can tie results back to ADO cases.

```bash
npm run ado -- test-results-from-build 9876
```

### `whoami`

Pings `/_apis/connectionData` and prints the resolved org/project/user. Use
this to verify env setup without making noisy calls.

```bash
npm run ado -- whoami
```

## Output schemas

Response shapes (cleaned up, with extraneous `_links` and `url` fields
stripped) are documented in [`references/schemas.md`](./references/schemas.md).
Read it whenever you're writing code that consumes this skill's output.

## Auth failure playbook

If you see `401 Unauthorized`:

1. Confirm `AZURE_DEVOPS_PAT` is set (`npm run ado -- whoami` reports which
   vars were picked up).
2. Check the PAT hasn't expired in ADO (User Settings → Personal Access Tokens).
3. Confirm the PAT has **Read** on both Work Items *and* Test Management. A
   PAT scoped only to Work Items will fail on `testplan_*` calls.
4. Regenerate, paste into `.env.local`, retry.

## Do NOT

- Commit `.env.local` (it's gitignored — keep it that way).
- Log the PAT or the `Authorization` header. The script redacts both.
- Add heavyweight dependencies. Keep the wrapper zero-dep (Node 20+ `fetch`).
- Use this skill to **mutate** ADO state in v1. Writes (create/update work
  items, results sync) are intentionally out of scope; add them explicitly when
  a use case appears.
