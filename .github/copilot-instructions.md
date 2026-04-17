# Playwright Test Automation Framework

You are assisting on a **Playwright + TypeScript** end-to-end test automation project.
Source of truth for test cases is **Azure DevOps Test Plans**; automated specs trace
back to those test cases by ID.

## Stack

- **Runner:** `@playwright/test` (TypeScript)
- **Pattern:** Page Object Model (POM) — see `.github/instructions/pom.instructions.md`
- **App under test:** Web app that renders **open Shadow DOM** in several components
  (Lit / Stencil / native web components). Selectors must pierce shadow roots.
- **Test-case management:** Azure DevOps Test Plans (accessed via the `azure-devops` **skill** at `.github/skills/azure-devops/` — a zero-dep Node CLI wrapping the ADO REST API; no MCP required)
- **App discovery:** **Playwright CLI** (`@playwright/cli`, pinned in devDependencies)
  drives the Discovery agent via the integrated terminal. No Playwright MCP — the
  CLI's stateful daemon + `snapshot` (accessibility tree) is what maps shadow-DOM
  elements. See `.github/agents/discovery.agent.md`.

## Repository Layout

```
tests/              # *.spec.ts — one spec per ADO test case, traced via @TC<id>
pages/              # Page Objects (one class per page)
components/         # Component Objects (reusable regions: header, modals, web-components)
fixtures/           # Custom Playwright fixtures (auth, API, test data)
selectors/          # Selector maps produced by the Discovery agent (*.selectors.json)
utils/              # Helpers (shadow-DOM traversal, data builders, API wrappers)
playwright.config.ts
```

## Non-Negotiable Rules

1. **One spec per ADO test case.** The `test(...)` title MUST contain `@TC<id>`
   (e.g. `test('Login with valid creds @TC12345', ...)`) so runs can be mapped back.
2. **No selectors in specs.** All locators live in Page / Component Objects.
3. **Prefer user-facing locators** (`getByRole`, `getByLabel`, `getByText`, `getByTestId`)
   over CSS/XPath — these pierce open shadow roots automatically.
4. **Every new test-case automation** starts from an ADO test case. Never invent a
   scenario without a test-case ID. Use the `/new-spec` prompt or the
   `test-case-puller` agent to fetch the case first.
5. **Before writing selectors for a new area**, invoke the `discovery` agent to
   snapshot the page and produce a `selectors/*.selectors.json` map. See
   `.github/agents/discovery.agent.md`.
6. **Hard-coded waits are forbidden.** Use web-first assertions (`expect(locator).toBeVisible()`)
   and `page.waitForResponse` / `page.waitForURL`.
7. **No assertions in Page Objects.** POs return locators/values; specs assert.

## Naming & Conventions

- Spec files: `tests/<area>/<feature>.spec.ts`
- Page Objects: `pages/<kebab-case>.page.ts` → class `<PascalCase>Page`
- Component Objects: `components/<kebab-case>.component.ts` → class `<PascalCase>Component`
- Fixtures: `fixtures/<name>.fixture.ts` exporting a typed `test` extension
- Selector maps: `selectors/<page-or-component>.selectors.json`

## When to Use Which Agent / Prompt

| Need | Use |
|---|---|
| Explore an unknown screen, map selectors (incl. shadow DOM) | `@discovery` agent (`.github/agents/discovery.agent.md`) |
| Fetch an ADO test case by ID and draft a spec | `/new-spec <test-case-id>` prompt |
| Scaffold a new Page Object file | `/new-page <PageName> <url>` prompt |
| Pull / list ADO test cases in a suite | `@test-case-puller` agent |
| Author a spec from discovery notes + test case | `@spec-author` agent |

## Tooling

**Skills** (local to the repo, loaded via the Agent Skills spec):

- **`azure-devops`** (`.github/skills/azure-devops/`) — wraps the ADO REST API
  with a zero-dep Node 20 CLI. Invoke via `npm run ado -- <subcommand>`.
  Subcommands: `whoami`, `get-work-item <id>`, `list-test-plans`,
  `list-test-suites --plan <id>`, `list-test-cases --plan <id> --suite <id>`,
  `search-workitems "<query>"`, `test-results-from-build <buildId>`. Read-only
  in v1. Auth via PAT in `.env.local` (`AZURE_DEVOPS_ORG`, `AZURE_DEVOPS_PROJECT`,
  `AZURE_DEVOPS_PAT`; optional `AZURE_DEVOPS_DEFAULT_PLAN_ID` /
  `AZURE_DEVOPS_DEFAULT_SUITE_ID`). See
  `.github/skills/azure-devops/SKILL.md` for full details and
  `references/schemas.md` for response shapes. Used by the test-case-puller
  agent and the `/new-spec` / `/sync-ado-suite` prompts. **No MCP server**
  — everything runs over plain HTTPS from the terminal, which is required
  on workstations that can't run MCPs.

**Playwright CLI** (`@playwright/cli`, pinned in `devDependencies`):

- Invoked through the terminal by the Discovery agent.
- Stateful daemon: `open` launches a browser session (use `-s=<name>` to
  isolate); `snapshot` / `click` / `fill` / etc. attach to that session.
- `snapshot` returns the accessibility tree, which **pierces open Shadow DOM**
  — that is how the agent gathers selectors.
- Run `npm install` once after cloning. Everything then runs via
  `npm exec --no-install -- playwright-cli ...` or `npm run pw -- ...`.

## Path-Specific Instructions

These auto-attach when you edit matching files:

- `pages/**`, `components/**` → `.github/instructions/pom.instructions.md`,
  `.github/instructions/selectors.instructions.md`
- `tests/**/*.spec.ts` → `.github/instructions/specs.instructions.md`,
  `.github/instructions/azure-devops.instructions.md`
- `fixtures/**` → `.github/instructions/fixtures.instructions.md`

## House Style

- TypeScript `strict: true`. No `any`; prefer `unknown` + narrowing.
- `async`/`await` everywhere; never mix raw Promises.
- Arrow functions for callbacks; `class` for Page / Component Objects.
- Self-documenting names. Comments only for non-obvious invariants or shadow-DOM quirks.
- No `console.log` in committed code — use `test.info().annotations` for diagnostic output.
