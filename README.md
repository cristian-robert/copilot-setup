# Playwright + GitHub Copilot Automation Framework

Opinionated GitHub Copilot configuration for a Playwright / TypeScript test
automation framework that:

- **Traces every spec back to an Azure DevOps Test Plan test case** via an `@TC<id>` tag
- **Uses Page Object Model** strictly (POs own locators; specs assert)
- **Explores the app with a Discovery agent** that drives the **Playwright CLI**
  (`@playwright/cli`) via the integrated terminal. `snapshot` gives the
  accessibility tree, which **pierces open Shadow DOM** — that is how the agent
  gathers selectors

## What's in here

```
.github/
├── copilot-instructions.md                    # Always-on project-wide rules
├── instructions/
│   ├── pom.instructions.md                    # applyTo: pages/**,components/**
│   ├── selectors.instructions.md              # applyTo: pages/**,components/**,selectors/**
│   ├── specs.instructions.md                  # applyTo: tests/**/*.spec.ts
│   ├── azure-devops.instructions.md           # applyTo: tests/**/*.spec.ts,scripts/**/*.ts
│   └── fixtures.instructions.md               # applyTo: fixtures/**/*.ts
├── prompts/
│   ├── new-spec.prompt.md                     # /new-spec <ado-id>
│   ├── new-page.prompt.md                     # /new-page <PageName> <url>
│   ├── discover.prompt.md                     # /discover <target>
│   └── sync-ado-suite.prompt.md               # /sync-ado-suite <planId> <suiteId>
├── agents/
│   ├── discovery.agent.md                     # @discovery
│   ├── spec-author.agent.md                   # @spec-author
│   └── test-case-puller.agent.md              # @test-case-puller
└── skills/
    └── azure-devops/                          # @azure-devops skill (replaces ADO MCP)
        ├── SKILL.md                           # Copilot/Claude Agent Skill spec
        ├── scripts/ado.mjs                    # Zero-dep Node CLI → ADO REST API
        └── references/schemas.md              # Response shapes
.env.example                                    # Copy to .env.local; fill ADO org/project/PAT
package.json                                    # Pinned devDeps (@playwright/cli)
package-lock.json                               # Locked install — committed
```

## Tooling

Everything runtime-external is pinned in `package.json`. Run `npm install`
once after cloning; the Playwright CLI then runs via `npm exec --no-install`.

| Tool | Package | Version | Purpose |
|---|---|---|---|
| Playwright CLI | [`@playwright/cli`](https://www.npmjs.com/package/@playwright/cli) | 0.1.8 | Stateful browser daemon driven by the Discovery agent (`open`, `snapshot`, `click`, `fill`, …). `snapshot` returns the accessibility tree — pierces open Shadow DOM. |
| `azure-devops` skill | `.github/skills/azure-devops/` | — | Zero-dep Node 20 CLI wrapping the ADO REST API. Invoked via `npm run ado -- <subcommand>`. Replaces the previous `@azure-devops/mcp` MCP server so this repo works on workstations that disallow MCPs. |

### Why no MCP servers?

Many workstations block MCP runtimes. To stay portable, this repo uses the
**Agent Skills** standard ([VS Code docs](https://code.visualstudio.com/docs/copilot/customization/agent-skills))
— a `SKILL.md` file plus a bundled script — instead of MCP. Copilot and
Claude both auto-discover `.github/skills/`, so the same skill definition
works across agents. The Discovery agent drives the pinned `@playwright/cli`
the same way (terminal, not MCP); its `snapshot` command returns the
accessibility tree and pierces open Shadow DOM.

## Typical Flow

### Automate a single test case

```
/new-spec 12345
```

1. `@test-case-puller` fetches TC12345 from ADO → `.ado/cases/TC12345.brief.md`
2. `@discovery` maps each target page's selectors (shadow-DOM aware) → `selectors/<page>.selectors.json`
3. `@spec-author` writes the Page Object(s) + spec → `pages/*.page.ts`, `tests/<area>/<feature>.spec.ts`
4. Spec runs locally via `npx playwright test`; failures loop back to (2) if root cause is a selector

### Survey coverage for a suite

```
/sync-ado-suite 42 108
```

Produces `.ado/coverage/plan-42-suite-108.md` with a table of which cases are
automated and which still need work, plus a brief per uncovered case.

### Explore an unknown page ad-hoc

```
/discover CheckoutPage /checkout
```

Runs the Discovery agent in isolation — no spec authoring.

## Shadow DOM Note

The app under test uses **open** Shadow DOM in several components. Playwright's
role / label / text / testid lookups pierce open shadow roots natively, so Page
Objects look normal. The Discovery agent flags shadow-hosted elements in the
selector map (`shadowRoot: true`) so reviewers know they're there. Closed
shadow roots are **not** pierceable — the agent reports them as blockers rather
than producing a flaky workaround.

See `.github/instructions/selectors.instructions.md` for the full rulebook.

## Repo Layout the Copilot Config Expects

```
tests/                # specs, one per ADO test case
pages/                # Page Objects
components/           # Component Objects
fixtures/             # Custom test fixtures
selectors/            # Selector maps (generated by the Discovery agent)
  screenshots/
.ado/
  cases/              # Test-case briefs pulled by @test-case-puller
  coverage/           # Suite coverage reports
storage/              # Storage-state files for auth (gitignored)
playwright.config.ts
```

## Getting started from zero

1. `npm install` — installs the pinned Playwright CLI.
2. Open the repo in **VS Code with GitHub Copilot Chat** (recent version —
   Agent Skills and the renamed `*.agent.md` files require it).
3. Configure the Azure DevOps skill:
   - `cp .env.example .env.local` (Windows: `copy .env.example .env.local`)
   - Fill in `AZURE_DEVOPS_ORG`, `AZURE_DEVOPS_PROJECT`, and `AZURE_DEVOPS_PAT`.
     Create the PAT at `https://dev.azure.com/<org>/_usersSettings/tokens`
     with **Read** scope on Work Items *and* Test Management.
   - Optionally set `AZURE_DEVOPS_DEFAULT_PLAN_ID` and
     `AZURE_DEVOPS_DEFAULT_SUITE_ID` so `--plan` / `--suite` flags can be
     omitted for day-to-day work.
   - Verify: `npm run ado -- whoami`.
4. Scaffold a Playwright test project in the repo root (`npx playwright@latest
   install` or add `@playwright/test` — the Copilot config assumes the
   folders `tests/`, `pages/`, `components/`, `fixtures/`; adjust `applyTo`
   globs if your layout differs).
5. Try `/new-spec <id>` with a real ADO test case.

## Files You Probably Want to .gitignore

```
# local env (ADO org/project/PAT for the azure-devops skill)
.env
.env.local
# storage state
storage/
# discovery screenshots (keep JSON maps, discard images)
selectors/screenshots/
# Playwright outputs
test-results/
playwright-report/
playwright/.cache/
```

> All of the above are already in the repo's `.gitignore`.
