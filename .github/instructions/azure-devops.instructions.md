---
name: 'Azure DevOps Traceability'
description: 'How specs tie back to ADO test cases, work items, and runs'
applyTo: 'tests/**/*.spec.ts,scripts/**/*.ts'
---

# Azure DevOps Integration Rules

Test cases are authored and owned in **Azure DevOps Test Plans**. Automation
mirrors them — it does not replace them. Every automated spec must map to an
existing test case.

## Fetching a Test Case

Use the `azure-devops` **skill** at `.github/skills/azure-devops/`. It wraps
the ADO REST API with a zero-dep Node CLI (no MCP required). Invoke via:

```bash
npm run ado -- <subcommand> [args...]
```

Relevant subcommands:

- `npm run ado -- list-test-plans`
- `npm run ado -- list-test-suites --plan <planId>`
- `npm run ado -- list-test-cases --plan <planId> --suite <suiteId>`
- `npm run ado -- get-work-item <id>` — full test-case detail, incl. parsed
  steps under `stepsParsed: [{ n, action, expected }]`
- `npm run ado -- search-workitems "<query>" [--type "Test Case"]`
- `npm run ado -- whoami` — verify auth + resolved config

Default plan / suite IDs can be set in `.env.local` (`AZURE_DEVOPS_DEFAULT_PLAN_ID`,
`AZURE_DEVOPS_DEFAULT_SUITE_ID`) so the `--plan` / `--suite` flags become
optional for day-to-day work.

Preferred flow: use the `/new-spec <id>` prompt or `@test-case-puller` agent,
which wrap these calls and produce a structured brief.

## Naming & Tagging

- Spec test title ends with `@TC<id>` (e.g. `@TC12345`).
- Spec file path mirrors the ADO suite structure when practical:
  `tests/<area>/<feature>.spec.ts`.
- If the test case belongs to a specific **Test Plan / Suite** that should run
  together, add a Playwright tag: `test('... @TC12345', { tag: '@smoke' }, ...)`.

## Steps → Assertions Mapping

When `get-work-item` returns `stepsParsed`, each entry's `expected` becomes
**one assertion** in the spec, in order. Comments are optional — the code
should already read as the steps.

Example (ADO case 12345: "Login with valid creds"):

```json
// npm run ado -- get-work-item 12345 --pretty  →  stepsParsed excerpt
[
  { "n": 1, "action": "Go to /login",                 "expected": "Login form visible" },
  { "n": 2, "action": "Enter valid creds, submit",    "expected": "Redirect to /dashboard" },
  { "n": 3, "action": "",                             "expected": "Welcome banner shown" }
]
```

```ts
test('Login with valid creds @TC12345', async ({ page }) => {
  const login = new LoginPage(page);
  await login.goto();
  await expect(login.submit).toBeVisible();          // step 1

  await login.signIn(env.user, env.pass);            // step 2
  await expect(page).toHaveURL(/\/dashboard/);       // step 2 expected

  const dashboard = new DashboardPage(page);
  await expect(dashboard.welcomeBanner).toBeVisible(); // step 3 expected
});
```

## Linking Bugs

When a test uncovers a defect:

- File the bug in ADO via the UI (v1 of the skill is read-only) and capture
  the ID.
- `test.skip(true, 'AB#<bug-id> — <short reason>')` until the bug is fixed.
- Re-enable the test in the same PR that closes the bug.

## Results Sync (Optional)

If CI publishes results back to ADO via a custom reporter, the `@TC<id>` tag
in the test title is what the reporter keys on. Do not rename or mangle that
tag. `npm run ado -- test-results-from-build <buildId>` can pull run data for
the reverse direction (build → ADO results) when diagnosing coverage gaps.

## Do NOT

- Create tests without an ADO test-case ID. If no case exists, create one in
  ADO (via the UI) first, then automate. The skill is read-only in v1.
- Edit an ADO test case's *steps* from code. The test plan is the source of
  truth — automation adapts to it, not the reverse.
- Store the ADO PAT in the repo. Put it in `.env.local` (gitignored). Shell-
  set env vars override `.env.local`; CI should inject the PAT as a masked
  secret.
- Log or echo the PAT. The skill's script redacts auth headers from errors —
  don't defeat that.
