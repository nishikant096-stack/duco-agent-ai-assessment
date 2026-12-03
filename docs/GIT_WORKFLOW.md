# Git & GitHub workflow

## Rules this repo follows

| Rule | How it is satisfied |
|------|---------------------|
| Private repo named `duco-agent-ai-assessment` | `gh repo create ... --private` (script verifies `isPrivate` and aborts otherwise) |
| Never public | No step changes visibility; script aborts if the repo is not private |
| Access for `shreyashegde2891` | `gh api -X PUT repos/<owner>/<repo>/collaborators/shreyashegde2891 -f permission=push` (invitation) |
| No direct commits to `main` | Branch protection where available + local `pre-push` hook + PR-only process |
| Feature branches | `feature/db-schema`, `feature/premium-engine`, `feature/checkout-idempotency`, `feature/frontend-journey` |
| Pull Request workflow | one PR per branch using `.github/pull_request_template.md` |
| Semantic commits | `commit-msg` hook locally + `commit-messages` job in CI |

The GitHub e-mail from the brief (`Shreyas.hegde91@gmail.com`) is only needed if the invitation has to be sent by e-mail instead of username; the username invite above is the normal route.

## One-time setup (automated)

```bash
# from the repo root, after unzipping
git config --global user.name  "Your Name"
git config --global user.email "your-github-email@example.com"

bash scripts/bootstrap-git.sh   # local history: 1 seed commit on main + 4 stacked feature branches
gh auth login                   # once
bash scripts/setup-github.sh    # private repo, collaborator, protection, push, open 4 PRs
```

Then merge the PRs **in order** with *Create a merge commit* (so the stacked branches collapse cleanly):

1. `feature/db-schema`
2. `feature/premium-engine`
3. `feature/checkout-idempotency`
4. `feature/frontend-journey`

## Branch protection on private repos

GitHub only offers server-side branch protection for **private** repositories on paid plans (Pro/Team/Enterprise). On a free personal account the API call in `setup-github.sh` is rejected and the script says so. In that case:

- the `pre-push` hook (`scripts/hooks/pre-push`) refuses any push to an existing `main`;
- all changes go through PRs;
- mention this limitation to the reviewer - it is a platform constraint, not an oversight.

## Manual alternative (no scripts)

```bash
git init -b main
bash scripts/install-hooks.sh

# seed commit (the only direct commit to main)
git add .gitignore .editorconfig docker-compose.yml README.md docs scripts .github
git commit -m "chore: bootstrap repository tooling, CI and documentation"

gh repo create duco-agent-ai-assessment --private --source=. --remote=origin
gh api -X PUT repos/<you>/duco-agent-ai-assessment/collaborators/shreyashegde2891 -f permission=push
git push -u origin main

git checkout -b feature/db-schema
git add backend/prisma backend/package.json backend/tsconfig*.json backend/nest-cli.json backend/.env.example
git commit -m "feat(db): add quotes and policies schema with NUMERIC(10,2) and status enum"
git push -u origin feature/db-schema
gh pr create --base main --fill
```

## Commit message format

```
<type>(<optional scope>): <imperative summary, max 72 chars>

<optional body: why, not what>
```

Types: `feat fix docs style refactor perf test build ci chore revert`.

Good: `feat(checkout): wrap policy creation in a database transaction`
Bad: `updated stuff`, `WIP`, `Fix.`
