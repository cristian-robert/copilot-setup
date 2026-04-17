---
description: 'List all test cases in an ADO suite and report automation coverage'
name: sync-ado-suite
argument-hint: '<plan-id> <suite-id>'
agent: test-case-puller
tools:
  - 'runCommands'
  - 'runInTerminal'
  - 'search/codebase'
  - 'editFiles'
---

Survey Azure DevOps suite **${input:suite-id}** in plan **${input:plan-id}** and
produce an automation-coverage report.

All ADO calls go through the `azure-devops` skill (`npm run ado -- ...`). See
`.github/skills/azure-devops/SKILL.md`. If `${input:plan-id}` / `${input:suite-id}`
are omitted, the skill falls back to `AZURE_DEVOPS_DEFAULT_PLAN_ID` /
`_SUITE_ID` in `.env.local`.

## Steps

1. Run:
   ```bash
   npm run ado -- list-test-cases --plan ${input:plan-id} --suite ${input:suite-id}
   ```
   Each entry returns `{ testCaseId, title, state, priority }`.
2. For each case, check `tests/**/*.spec.ts` for a `test(...)` title containing
   `@TC<case-id>`.
3. Write a coverage report to
   `.ado/coverage/plan-${input:plan-id}-suite-${input:suite-id}.md`:

   ```markdown
   | ADO ID | Title | State | Automated? | Spec File |
   |--------|-------|-------|-----------|-----------|
   | 12345  | Login with valid creds | Ready | ✅ | tests/auth/login.spec.ts |
   | 12346  | Login wrong password | Ready | ❌ |  |
   ```

4. Count automated vs total; report percentage.
5. For any unautomated "Ready" cases, pull the brief via
   `npm run ado -- get-work-item <testCaseId>` and have `@test-case-puller`
   write `.ado/cases/TC<id>.brief.md` so they're ready to hand off to
   `@spec-author` when the user picks one up.

Do NOT create specs automatically — only the report and briefs.
