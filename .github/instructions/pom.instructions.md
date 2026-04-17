---
name: 'Page Object Model Rules'
description: 'POM authoring conventions for Page and Component objects'
applyTo: 'pages/**/*.ts,components/**/*.ts'
---

# Page Object Model Rules

## File & Class Shape

- One class per file. Filename `kebab-case.page.ts` or `.component.ts`.
- Export the class as a named export, not default.
- Constructor accepts only `(readonly page: Page)` — no implicit globals.
- Expose locators as **readonly class fields** initialized in the constructor.
  Do not create locators inside methods; reuse the field.

```ts
import { Page, Locator, expect } from '@playwright/test';

export class LoginPage {
  readonly url = '/login';
  readonly email: Locator;
  readonly password: Locator;
  readonly submit: Locator;
  readonly errorBanner: Locator;

  constructor(readonly page: Page) {
    this.email = page.getByLabel('Email');
    this.password = page.getByLabel('Password');
    this.submit = page.getByRole('button', { name: 'Sign in' });
    this.errorBanner = page.getByRole('alert');
  }

  async goto() {
    await this.page.goto(this.url);
    await expect(this.submit).toBeVisible();
  }

  async signIn(email: string, password: string) {
    await this.email.fill(email);
    await this.password.fill(password);
    await this.submit.click();
  }
}
```

## Method Rules

- Methods describe **user intent** (`signIn`, `openFiltersPanel`), not mechanics
  (`clickButton3`). If you cannot name it by intent, it does not belong here.
- **No assertions in Page Objects** other than small "is-ready" guards inside `goto`
  or waits that guarantee the page is loaded. Business assertions live in specs.
- Return `Promise<void>` for actions, `Promise<T>` for data extraction, or a new
  Page Object instance when the action navigates (e.g. `signIn` → `return new DashboardPage(this.page)`).
- Never throw custom errors; let Playwright's timeout assertions surface failures.

## Composition (Component Objects)

Shared UI regions (header, nav, modals, web-components) live in `components/` and
are exposed as **fields on the owning Page Object**:

```ts
export class DashboardPage {
  readonly header: HeaderComponent;
  readonly userMenu: UserMenuComponent;

  constructor(readonly page: Page) {
    this.header = new HeaderComponent(page);
    this.userMenu = new UserMenuComponent(page);
  }
}
```

## What NOT to Do

- No raw `page.locator('css > selector')` unless no role/label/testid exists and
  the choice is documented in a one-line comment.
- No test data defined in Page Objects — data comes from fixtures or test args.
- No `page.waitForTimeout`. Use `expect(locator).toBe...` which auto-retries.
- No network interception in POs — that lives in fixtures.
- Do not leak implementation details (CSS classes, internal IDs) through method names.

## Selector Source of Truth

When authoring a new Page Object, read the matching selector map from `selectors/`
(produced by the Discovery agent). If none exists, invoke the `@discovery` agent first
— do not guess selectors, especially for shadow-DOM components.

See also: `.github/instructions/selectors.instructions.md`.
