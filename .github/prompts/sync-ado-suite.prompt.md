---
description: 'List all test cases in an ADO suite and report automation coverage'
name: sync-ado-suite
argument-hint: '<plan-id> <suite-id>'
agent: test-case-puller
tools:
  - 'azure-devops/*'
  - 'search/codebase'
  - 'editFiles'
---

Survey Azure DevOps suite **${input:suite-id}** in plan **${input:plan-id}** and
produce an automation-coverage report.

## Steps

1. `testplan_list_test_cases({ project, planId: ${input:plan-id}, suiteId: ${input:suite-id} })`.
2. For each case, check `tests/**/*.spec.ts` for a `test(...)` title containing
   `@TC<case-id>`.
3. Write a coverage report to `.ado/coverage/plan-${input:plan-id}-suite-${input:suite-id}.md`:

   ```markdown
   | ADO ID | Title | State | Automated? | Spec File |
   |--------|-------|-------|-----------|-----------|
   | 12345  | Login with valid creds | Ready | ✅ | tests/auth/login.spec.ts |
   | 12346  | Login wrong password | Ready | ❌ |  |
   ```

4. Count automated vs total; report percentage.
5. For any unautomated "Ready" cases, pull the brief (`.ado/cases/TC<id>.brief.md`)
   so they're ready to hand off to `@spec-author` when the user picks one up.

Do NOT create specs automatically — only the report and briefs.
