---
name: 'Spec Authoring Rules'
description: 'How to write Playwright spec files that trace back to Azure DevOps'
applyTo: 'tests/**/*.spec.ts'
---

# Spec Authoring Rules

## File Layout

- One file per feature area under `tests/<area>/<feature>.spec.ts`.
- Import Page Objects from `pages/` and fixtures from `fixtures/`.
- Use the custom `test` from `fixtures/` (not `@playwright/test` directly) so
  fixtures are applied automatically.

```ts
import { test, expect } from '../fixtures';
import { LoginPage } from '../../pages/login.page';
import { DashboardPage } from '../../pages/dashboard.page';
```

## Test Structure

- Group related tests in a `test.describe('<feature>', ...)`.
- Each `test(...)` title ends with `@TC<id>` — the Azure DevOps test case ID.
- Arrange → Act → Assert. One logical user journey per test.
- Assertions use `expect(locator).toBe...` (web-first), not `expect(await locator.textContent())`.

```ts
test.describe('Login', () => {
  test('valid credentials land on dashboard @TC12345', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.signIn('user@example.com', 'correctHorse');

    const dashboard = new DashboardPage(page);
    await expect(dashboard.welcomeBanner).toContainText('Welcome');
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test('invalid password shows error @TC12346', async ({ page }) => {
    const login = new LoginPage(page);
    await login.goto();
    await login.signIn('user@example.com', 'wrong');
    await expect(login.errorBanner).toHaveText(/invalid credentials/i);
  });
});
```

## Traceability

- The `@TC<id>` tag is MANDATORY and matches one Azure DevOps test case.
- Use `test.info().annotations.push({ type: 'ado-test-case', description: '12345' })`
  inside the test if you need the id available to the reporter.
- If the behavior covers multiple test cases, file separate `test()` blocks —
  don't collapse them to share IDs.

## Parametrized Tests

For data-driven tests derived from one ADO test case, use `test.describe.each`
and keep all variants under the same `@TC<id>`:

```ts
for (const { role, landing } of cases) {
  test(`${role} lands on ${landing} @TC12350`, async ({ page }) => { /* … */ });
}
```

## Fixtures

- Always get `page`, `context`, auth, test-data from fixtures — never instantiate
  an auth flow inline.
- Reset state via fixtures' `use` teardown, not manual cleanup at the end of tests.

## What NOT to Do

- No `page.locator('…')` in specs — all locators live on Page Objects.
- No `page.waitForTimeout(n)`.
- No `test.skip()` without a comment linking the ADO bug ID: `test.skip(true, 'AB#98765 — backend flake')`.
- No screenshots unless diagnostic (`test.info().attach`). Traces are enabled in
  the config for failures.
- Never log passwords, tokens, or PII with `console.log`.

## Flaky Test Policy

- If a test fails intermittently, do NOT add retries or waits. File an ADO bug,
  `test.skip()` with the bug link, and escalate. Retries hide real problems.
