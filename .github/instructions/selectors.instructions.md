---
name: 'Selector Strategy (incl. Shadow DOM)'
description: 'How to pick resilient locators, with explicit rules for open shadow roots'
applyTo: 'pages/**/*.ts,components/**/*.ts,selectors/**/*.json'
---

# Selector Strategy

The app under test ships **open Shadow DOM** in several components. Playwright's
engine pierces open shadow roots for role/label/text/testid lookups, so almost all
selectors should use those. Raw CSS does *not* pierce shadow boundaries.

## Priority Order (use the highest that works)

1. **`getByRole(role, { name })`** — the default. Works across shadow roots,
   matches the accessibility tree, survives DOM refactors.
2. **`getByLabel(text)`** — for form fields.
3. **`getByTestId(id)`** — when the team has added `data-testid`. Works across
   shadow roots. Preferred over text when copy may change.
4. **`getByText(text, { exact })`** — for unique static text. Avoid for dynamic
   copy (user names, dates, counts).
5. **`getByPlaceholder(text)` / `getByAltText(text)`** — niche but fine.
6. **CSS only as last resort**, and *never* across a shadow boundary (won't match).

## Shadow DOM Rules

- **Open shadow root** — role / label / text / testid all work unmodified. Use
  them. No special syntax needed.
- **Nested shadow roots** — chain locators: `page.getByRole('navigation').getByRole('button', { name: 'Menu' })`.
- **Closed shadow root** — cannot be pierced from Playwright. Document the case
  and coordinate with the app team to open the root or expose a testid hook. Do
  not attempt to force-pierce via `evaluate` — the test will be flaky.
- **Web-component hosts with light-DOM children** — target the slotted content
  directly; don't select the host wrapper unless asserting the wrapper itself.
- **Custom elements without roles** — request a `role` + accessible name from
  the app team; do not compensate by chaining brittle CSS.

## Forbidden Patterns

- `page.locator('>>>')` / custom piercing engines — not supported.
- `page.locator('div.x-123-abc')` — hashed/generated class names; fragile.
- `page.locator('nth-child(…)')` or positional XPath — breaks on re-order.
- `waitForTimeout` to work around "flaky" selectors — fix the selector, not the symptom.

## When in Doubt → Discovery Agent

If a target element has no role, label, or testid, **stop and invoke** the
`@discovery` agent on that page. It will:

1. `browser_navigate` to the page.
2. `browser_snapshot` — dumps the accessibility tree including open shadow roots.
3. Flag shadow-DOM components, missing roles, and testid gaps.
4. Produce `selectors/<page>.selectors.json` with the chosen locator for each
   interactive element plus fallbacks.

Read that JSON and use its `chosen` locator verbatim in your Page Object.

## Selector Map Format

`selectors/<page-or-component>.selectors.json`:

```json
{
  "page": "LoginPage",
  "url": "/login",
  "generatedBy": "discovery-agent",
  "generatedAt": "2026-04-17T10:00:00Z",
  "elements": {
    "emailInput": {
      "chosen": "getByLabel('Email')",
      "fallbacks": ["getByTestId('login-email')"],
      "shadowRoot": false,
      "notes": ""
    },
    "submitButton": {
      "chosen": "getByRole('button', { name: 'Sign in' })",
      "fallbacks": [],
      "shadowRoot": true,
      "notes": "Lives inside <auth-form> web component (open shadow root)"
    }
  }
}
```

Page Objects consume these maps — do not re-derive selectors in the PO itself.
