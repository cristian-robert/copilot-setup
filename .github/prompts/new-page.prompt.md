---
description: 'Scaffold a new Page Object (reads the selector map if one exists; invokes discovery if not)'
name: new-page
argument-hint: '<PageName> <url>'
agent: agent
tools:
  - 'runCommands'
  - 'runInTerminal'
  - 'search/codebase'
  - 'editFiles'
---

Create a new Page Object.

- **Name:** ${input:page-name} (e.g. `CheckoutPage`)
- **URL:** ${input:url}

## Steps

1. Check `selectors/${input:page-name}.selectors.json` — if it does not exist,
   hand off to `@discovery` to produce it first.
2. Create `pages/<kebab-case>.page.ts` following
   `.github/instructions/pom.instructions.md`:
   - Class named `${input:page-name}` with `readonly page: Page` constructor arg.
   - Readonly locator fields for every element in the selector map, using the
     map's `chosen` locator verbatim.
   - `goto()` method that navigates to ${input:url} and waits on the primary
     landing element.
   - Intent-named action methods for any common flows (ask me if unclear).
3. Do NOT add assertions in the Page Object (beyond the `goto` landing wait).
4. Report the file created and list of locator fields exposed.
