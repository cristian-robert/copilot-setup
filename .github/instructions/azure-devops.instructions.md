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

Use the `azure-devops` MCP server (configured in `.vscode/mcp.json`). Relevant
tools:

- `testplan_list_test_plans({ project })`
- `testplan_list_test_suites({ project, planId })`
- `testplan_list_test_cases({ project, planId, suiteId })`
- `wit_get_work_item({ project, id })` — full test-case details incl. steps
- `search_workitem({ project, searchText })`

Preferred flow: use the `/new-spec <id>` prompt or `@test-case-puller` agent,
which wrap these calls and produce a structured brief.

## Naming & Tagging

- Spec test title ends with `@TC<id>` (e.g. `@TC12345`).
- Spec file path mirrors the ADO suite structure when practical:
  `tests/<area>/<feature>.spec.ts`.
- If the test case belongs to a specific **Test Plan / Suite** that should run
  together, add a Playwright tag: `test('... @TC12345', { tag: '@smoke' }, ...)`.

## Steps → Assertions Mapping

When a test case has numbered steps with "Expected result" fields, each expected
result becomes **one assertion** in the spec, in order. Comments are optional —
the code should already read as the steps.

Example (ADO case 12345: "Login with valid creds"):
| Step | Action | Expected |
|---|---|---|
| 1 | Go to /login | Login form visible |
| 2 | Enter valid creds, submit | Redirect to /dashboard |
| 3 | | Welcome banner shown |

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

- File the bug in ADO via `wit_create_work_item({ type: 'Bug', ... })` (or
  manually in the UI) and capture the ID.
- `test.skip(true, 'AB#<bug-id> — <short reason>')` until the bug is fixed.
- Re-enable the test in the same PR that closes the bug.

## Results Sync (Optional)

If CI publishes results back to ADO via `testplan_show_test_results_from_build_id`
or a custom reporter, the `@TC<id>` tag in the test title is what the reporter
keys on. Do not rename or mangle that tag.

## Do NOT

- Create tests without an ADO test-case ID. If no case exists, create one in
  ADO first (via the MCP `testplan_create_test_case` tool or the UI), then
  automate.
- Edit an ADO test case's *steps* from code unless explicitly asked. The test
  plan is the source of truth — automation adapts to it, not the reverse.
- Store ADO PATs in the repo. The MCP server handles auth (Entra ID OAuth by
  default; PATs via env only for CI).
