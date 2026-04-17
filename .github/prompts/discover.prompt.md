---
description: 'Invoke the Discovery agent to map selectors for a page or flow (shadow-DOM aware, Playwright CLI-driven)'
name: discover
argument-hint: '<page-name-or-flow-description> [url]'
agent: discovery
tools:
  - 'runCommands'
  - 'runInTerminal'
  - 'editFiles'
---

Explore and map selectors for: **${input:target}**

Follow the workflow in `.github/agents/discovery.agent.md`. You drive
`@playwright/cli` via the terminal (`npm run pw -- -s=<session> ...`). No
Playwright MCP.

1. `open <url>` in a named session (`-s=discover-<feature>`); load storage
   state if auth is needed.
2. `snapshot` → the a11y tree pierces open shadow roots; this is your evidence.
3. Enumerate interactive elements; classify shadow-hosted ones (note the host
   tag like `<auth-form>`).
4. Choose the best locator per element (role → label → testid → text → CSS last
   resort); record fallbacks.
5. Verify ~5 critical locators by performing the corresponding CLI action
   (`click`/`fill` by ref).
6. Write `selectors/<page>.selectors.json` + `selectors/screenshots/<page>.png`.
7. `close` the session. Report: element count, shadow-DOM count, gaps to flag
   to the app team (including any closed shadow roots).

Do NOT author Page Objects or specs — that's the next step. After writing the
map, offer the "Author the spec" handoff.
