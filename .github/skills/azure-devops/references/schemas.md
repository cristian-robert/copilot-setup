# Azure DevOps Skill — Response Schemas

Shapes produced by `scripts/ado.mjs`. All responses are JSON; arrays are
unwrapped from ADO's `{ count, value: [...] }` envelope. Verbose fields
(`_links`, `url`, internal GUIDs) are stripped unless otherwise noted.

## `whoami`

```json
{
  "org": "contoso",
  "project": "MyProject",
  "apiVersion": "7.1",
  "defaultPlanId": "42",
  "defaultSuiteId": "108",
  "authenticatedUser": "Jane Doe",
  "authenticatedUserId": "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"
}
```

## `get-work-item <id>`

Raw ADO work-item payload (`_apis/wit/workitems/{id}?$expand=all`), augmented
with `stepsParsed` when `Microsoft.VSTS.TCM.Steps` is present (i.e. the work
item is a Test Case).

```json
{
  "id": 12345,
  "rev": 7,
  "fields": {
    "System.Id": 12345,
    "System.WorkItemType": "Test Case",
    "System.Title": "Login with valid credentials",
    "System.State": "Ready",
    "System.AreaPath": "Product\\Web\\Auth",
    "System.IterationPath": "Product\\Sprint 101",
    "System.Tags": "smoke; auth",
    "Microsoft.VSTS.Common.Priority": 2,
    "Microsoft.VSTS.TCM.Steps": "<steps id=\"0\" last=\"2\">…</steps>"
  },
  "relations": [ /* linked work items, attachments, etc. */ ],
  "stepsParsed": [
    { "n": 1, "action": "Navigate to /login",              "expected": "Login form is visible" },
    { "n": 2, "action": "Enter valid creds, click Sign in", "expected": "Redirect to /dashboard" },
    { "n": 3, "action": "",                                 "expected": "Welcome banner shows first name" }
  ]
}
```

**Consumer tips:**
- Use `stepsParsed` rather than parsing `Microsoft.VSTS.TCM.Steps` yourself.
- `stepsParsed[i].action` / `.expected` are plain text (HTML stripped,
  entities decoded, line breaks normalized to `\n`).
- Empty strings are preserved (step 3 above has no action, only an expected
  result — common in ADO for compound assertions).

## `list-test-plans`

```json
[
  {
    "id": 42,
    "name": "2026 Regression",
    "state": "Active",
    "areaPath": "Product\\Web",
    "iteration": "Product\\Sprint 101",
    "rootSuiteId": 43
  }
]
```

## `list-test-suites --plan <planId>`

```json
[
  {
    "id": 108,
    "name": "Auth",
    "suiteType": "staticTestSuite",
    "parentSuiteId": 43,
    "testCaseCount": 12,
    "inheritDefaultConfigurations": true
  }
]
```

## `list-test-cases --plan <planId> --suite <suiteId>`

```json
[
  {
    "testCaseId": 12345,
    "title": "Login with valid credentials",
    "state": "Ready",
    "assignedTo": "Jane Doe <jane@contoso.com>",
    "priority": "2",
    "pointAssignments": 1
  }
]
```

**Consumer tips:**
- This is a *summary* — call `get-work-item <testCaseId>` to get the steps.
- `pointAssignments` is the number of test configurations the case runs
  against; 0 means the case is in the suite but not assigned to a config.

## `search-workitems "<query>"`

```json
[
  {
    "id": 12345,
    "workItemType": "Test Case",
    "title": "Login with valid credentials",
    "state": "Ready",
    "areaPath": "Product\\Web\\Auth"
  }
]
```

**Consumer tips:**
- Pass `id` directly to `get-work-item` — already a number.
- Default filter is `System.WorkItemType = "Test Case"`. Pass `--type ""` to
  search across all work-item types.
- Matches Title OR Description via WIQL `CONTAINS` (case-insensitive). Results
  are ordered by `System.ChangedDate DESC`, so freshly-edited cases come first.

## `test-results-from-build <buildId>`

```json
[
  {
    "runId": 9876,
    "name": "CI run — build 123",
    "state": "Completed",
    "totalTests": 42,
    "passedTests": 40,
    "incompleteTests": 0,
    "unanalyzedTests": 2,
    "results": [
      {
        "id": 100000,
        "testCaseTitle": "Login with valid creds @TC12345",
        "outcome": "Passed",
        "durationInMs": 2340,
        "failureType": null,
        "errorMessage": null,
        "automatedTestName": "tests/auth/login.spec.ts › Login with valid creds @TC12345"
      }
    ]
  }
]
```

**Consumer tips:**
- Extract the ADO case ID by matching `@TC(\d+)` in `testCaseTitle`. Correlate
  back to the Test Plan by calling `get-work-item <id>` and reading
  `fields.System.Tags` / the suite relations.
- `outcome` values: `Passed | Failed | Inconclusive | Timeout | Aborted |
  Blocked | NotExecuted | Warning | Error | NotApplicable | Paused |
  InProgress | NotImpacted | None`. Most runs only surface the first few.

## Error shape

All errors come out on stderr as plain text — never JSON — and exit with code 1:

```
ADO GET 401 Unauthorized — https://dev.azure.com/contoso/_apis/connectionData?api-version=7.1
{"$id":"1","innerException":null,"message":"TF400813: The user '...' is not authorized to access this resource."}
```

Scripts should check the exit code, not try to parse stderr as JSON.
