#!/usr/bin/env bash
# Dependency-free secret scanner. Fails (exit 1) if anything that looks like a real credential is
# present in tracked/staged-able files. Run locally, from the pre-push hook and in CI.
# Allow-listed on purpose: the throw-away local Postgres defaults ("careshield") and tok_* mock tokens.
set -uo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || (cd "$(dirname "$0")/.." && pwd))"

PATTERNS=(
  'AKIA[0-9A-Z]{16}'                                   # AWS access key id
  'ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{50,}'   # GitHub tokens
  'sk_live_[A-Za-z0-9]{16,}|rk_live_[A-Za-z0-9]{16,}'  # Stripe live keys
  'xox[baprs]-[A-Za-z0-9-]{10,}'                       # Slack tokens
  '-----BEGIN (RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----'
  'AIza[0-9A-Za-z_-]{35}'                              # Google API key
  'eyJ[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{15,}\.[A-Za-z0-9_-]{10,}' # JWT
  '(postgres(ql)?|mysql|mongodb(\+srv)?)://[^:/@ ]+:[^@ ]{4,}@(?!localhost|127\.0\.0\.1|postgres)'  # real-host DB URL with password
  '(api[_-]?key|secret|passwd|password)["'"'"' ]*[:=]["'"'"' ]*[A-Za-z0-9/+_-]{20,}'  # long literal assignments
)

if git rev-parse --git-dir >/dev/null 2>&1; then
  FILES=$(git ls-files --cached --others --exclude-standard)
else
  FILES=$(find . -type f -not -path '*/node_modules/*' -not -path './.git/*' | sed 's#^\./##')
fi

status=0
# 1) .env files must never be tracked (only *.example)
while read -r f; do
  case "$f" in
    *.env.example|*/.env.example) ;;
    .env|*/.env|.env.*|*/.env.*) echo "ERROR: env file would be committed: $f"; status=1 ;;
  esac
done <<< "$FILES"

# 2) credential patterns
for p in "${PATTERNS[@]}"; do
  hits=$(echo "$FILES" | grep -v -E '(^|/)(scan-secrets\.sh|package-lock\.json)$' | xargs -r grep -I -n -P "$p" 2>/dev/null || true)
  if [ -n "$hits" ]; then echo "ERROR: possible secret ($p):"; echo "$hits" | cut -c1-160; status=1; fi
done

[ $status -eq 0 ] && echo "scan-secrets: clean (${#PATTERNS[@]} patterns, $(echo "$FILES" | wc -l) files)"
exit $status
