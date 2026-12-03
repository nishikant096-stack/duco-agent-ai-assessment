#!/usr/bin/env bash
# Creates the PRIVATE GitHub repo, grants access, protects main, pushes branches and opens PRs.
# Requires: GitHub CLI (`gh auth login` done) and a local history from scripts/bootstrap-git.sh.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

REPO_NAME="duco-agent-ai-assessment"
REVIEWER="shreyashegde2891"

OWNER="$(gh api user --jq .login)"
FULL="$OWNER/$REPO_NAME"

echo "==> Creating PRIVATE repository $FULL"
if gh repo view "$FULL" >/dev/null 2>&1; then
  echo "    already exists - checking visibility"
else
  gh repo create "$FULL" --private --source=. --remote=origin
fi
[ "$(gh repo view "$FULL" --json isPrivate --jq .isPrivate)" = "true" ] || { echo "Repo is NOT private - aborting." >&2; exit 1; }

echo "==> Granting $REVIEWER access (they receive an invitation)"
gh api -X PUT "repos/$FULL/collaborators/$REVIEWER" -f permission=push >/dev/null

echo "==> Seeding main (the only permitted direct push; the pre-push hook allows creating the branch)"
git push -u origin main

echo "==> Protecting main (PR required, no force-push, no deletion)"
if ! gh api -X PUT "repos/$FULL/branches/main/protection" --input - >/dev/null 2>&1 <<'JSON'
{
  "required_status_checks": null,
  "enforce_admins": true,
  "required_pull_request_reviews": { "required_approving_review_count": 0 },
  "restrictions": null,
  "allow_force_pushes": false,
  "allow_deletions": false
}
JSON
then
  echo "    NOTE: GitHub does not allow branch protection on private repos of free personal accounts."
  echo "    Fallbacks already in place: pre-push hook (scripts/hooks/pre-push) + PR-only workflow."
  echo "    To enforce it server-side, upgrade the plan or move the repo to an organisation."
fi

echo "==> Pushing feature branches and opening Pull Requests (merge them in this order, using 'Create a merge commit')"
open_pr() { # open_pr <branch> <title>
  git push -u origin "$1"
  gh pr create --base main --head "$1" --title "$2" --body-file .github/pull_request_template.md || true
}
open_pr feature/db-schema            "feat(db): quotes/policies schema with state machine and NUMERIC(10,2)"
open_pr feature/premium-engine       "feat(insurance): premium engine, eligibility rules and validated DTOs"
open_pr feature/checkout-idempotency "feat(checkout): atomic checkout with idempotency and quote API"
open_pr feature/frontend-journey     "feat(frontend): Next.js buy journey with expiry countdown and safe payment"

echo "Done. Repo: https://github.com/$FULL"
