---
description: 'Scaffold a Playwright spec from an Azure DevOps test case ID'
name: new-spec
argument-hint: '<ado-test-case-id>'
agent: agent
tools:
  - 'runCommands'
  - 'runInTerminal'
  - 'search/codebase'
  - 'search/usages'
  - 'editFiles'
---

Generate a new Playwright spec and any required Page Objects from the Azure
DevOps test case referenced below. Follow the project's POM + traceability rules.

**ADO test case ID:** ${input:ado-test-case-id}

## Pipeline

1. **Pull the test case.** Hand off to `@test-case-puller` with the ID above.
   It will call the `azure-devops` skill
   (`npm run ado -- get-work-item ${input:ado-test-case-id}`) and write
   `.ado/cases/TC${input:ado-test-case-id}.brief.md`, identifying target pages.

2. **Discover selectors.** For each target page that does not already have a
   map under `selectors/`, hand off to `@discovery` to produce one. Pay special
   attention to shadow-DOM elements — the app uses open shadow roots in several
   components.

3. **Author the spec.** Hand off to `@spec-author` to create / extend Page
   Objects under `pages/` (or `components/`) and write the spec under
   `tests/<area>/<feature>.spec.ts`. The `test(...)` title MUST end with
   `@TC${input:ado-test-case-id}`.

4. **Verify.** Run `npx playwright test <new-spec> --reporter=line`. If it fails
   because of a selector, loop back to step 2 for that page.

## Output

Report:
- Files created / modified
- The full `test(...)` title (should contain `@TC${input:ado-test-case-id}`)
- Command to re-run the spec
- Any gaps flagged by discovery (e.g. app-side testid requests)
- Any preconditions the user must set up (test data, env vars) before running
