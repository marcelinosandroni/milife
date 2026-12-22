# Branch protection model — milife

The protection model for `develop` and `main`, importable as GitHub rulesets.

| File | Branch | Rules |
| --- | --- | --- |
| `develop.json` | `develop` | PR required, required checks `Verify` / `Build` / `E2E`, no deletion, no force push |
| `main.json` | `main` | PR required (+1 approval), required checks `Verify` / `Build` / `E2E`, no deletion, no force push |

`Verify`, `Build` and `E2E` are the job names in `.github/workflows/ci.yml`.

## GitHub plan constraint (recorded at TASK-2.3)

The `milife` repository is private on a free GitHub account. GitHub rejects
rulesets and branch protection on private repositories for free accounts:

```
{"message":"Upgrade to GitHub Pro or make this repository public to enable this feature.","status":"403"}
```

So the rules could not be activated at TASK-2.3. The model is committed here as
the source of truth; activate it when the repository becomes public or the
account is on GitHub Pro (Rules → Rulesets → New ruleset → Import a ruleset).

Until then the flow is enforced by convention and process:
PR-only merges to `develop`, green `CI` before merging, and a merge to `main`
only with explicit user confirmation.

## Verify / apply

Check the active rules on a branch:

```bash
gh api repos/marcelinosandroni/milife/rules/branches/develop
```

Apply (requires GitHub Pro or a public repository):

```bash
gh api --method POST repos/marcelinosandroni/milife/rulesets \
  --input .github/rulesets/develop.json
gh api --method POST repos/marcelinosandroni/milife/rulesets \
  --input .github/rulesets/main.json
```
