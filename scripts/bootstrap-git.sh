#!/usr/bin/env bash
# Builds a clean, reviewable git history from the working tree:
#
#   main  <- one seed commit (repo tooling + docs)            [the only direct commit to main]
#   feature/db-schema            (Phase 1)
#   feature/premium-engine       (Phase 2 - pure domain logic)
#   feature/checkout-idempotency (Phase 2 API + Phase 4)
#   feature/frontend-journey     (Phase 3)
#
# Every branch is stacked on the previous one and contains small semantic commits.
# Nothing is pushed here - run scripts/setup-github.sh afterwards.
set -euo pipefail
cd "$(git rev-parse --show-toplevel 2>/dev/null || dirname "$(dirname "$0")")"

if [ -d .git ] && [ -n "$(git log --oneline 2>/dev/null | head -1)" ]; then
  echo "A git history already exists - refusing to rewrite it." >&2
  exit 1
fi

git init -q -b main 2>/dev/null || { git init -q && git checkout -q -b main; }

if [ -z "$(git config user.email || true)" ]; then
  echo "Set your identity first:" >&2
  echo "  git config user.name  \"Your Name\"" >&2
  echo "  git config user.email \"you@example.com\"" >&2
  exit 1
fi

bash scripts/install-hooks.sh >/dev/null   # so every commit below is validated by the commit-msg hook

commit() { # commit <message> <paths...>
  local message="$1"; shift
  git add -- "$@"
  git commit -q -m "$message"
  echo "  $message"
}

echo "main:"
commit "chore: bootstrap repository tooling, CI and documentation" \
  .gitignore .editorconfig docker-compose.yml README.md docs scripts .github

echo "feature/db-schema:"
git checkout -q -b feature/db-schema
commit "build(backend): scaffold NestJS project with Prisma tooling" \
  backend/package.json backend/tsconfig.json backend/tsconfig.build.json backend/nest-cli.json backend/.env.example
commit "feat(db): model quotes, policies and idempotency keys with status enum" \
  backend/prisma/schema.prisma
commit "feat(db): add initial migration with NUMERIC(10,2) money and CHECK constraints" \
  backend/prisma/migrations

echo "feature/premium-engine:"
git checkout -q -b feature/premium-engine
commit "feat(insurance): add stable error codes and prisma error helper" \
  backend/src/common
commit "feat(insurance): add quote state machine with transition guards" \
  backend/src/insurance/quote-state-machine.ts backend/src/insurance/quote-state-machine.spec.ts
commit "feat(insurance): add deterministic premium calculator in integer paise" \
  backend/src/insurance/premium.calculator.ts backend/src/insurance/premium.calculator.spec.ts
commit "feat(insurance): add underwriting eligibility rules" \
  backend/src/insurance/eligibility.ts backend/src/insurance/eligibility.spec.ts
commit "feat(insurance): add validated request DTOs" \
  backend/src/insurance/dto

echo "feature/checkout-idempotency:"
git checkout -q -b feature/checkout-idempotency
commit "feat(payment): add payment client abstraction and mock gateway" \
  backend/src/payment
commit "feat(prisma): add global PrismaService and module" \
  backend/src/prisma
commit "feat(quote): add quote creation with 15 minute lock and medical declaration" \
  backend/src/insurance/views.ts backend/src/insurance/quote.service.ts
commit "feat(checkout): add idempotency service backed by PostgreSQL" \
  backend/src/insurance/idempotency.service.ts
commit "feat(checkout): add atomic checkout with refund compensation" \
  backend/src/insurance/checkout.service.ts backend/src/insurance/checkout.service.spec.ts
commit "feat(api): expose /api/v1/insurance endpoints and bootstrap app" \
  backend/src/insurance/insurance.controller.ts backend/src/insurance/insurance.module.ts \
  backend/src/app.module.ts backend/src/main.ts

echo "feature/frontend-journey:"
git checkout -q -b feature/frontend-journey
commit "build(frontend): scaffold Next.js, Tailwind and TypeScript config" \
  frontend/package.json frontend/tsconfig.json frontend/next.config.mjs frontend/postcss.config.mjs \
  frontend/tailwind.config.ts frontend/.env.example
commit "feat(frontend): add server-only API client, shared types and server actions" \
  frontend/src/lib frontend/src/app/actions.ts
commit "feat(frontend): add layout and accessible quote form" \
  frontend/src/app/layout.tsx frontend/src/app/globals.css frontend/src/app/page.tsx \
  frontend/src/components/QuoteForm.tsx frontend/src/components/Alert.tsx frontend/src/components/Spinner.tsx
commit "feat(frontend): add server-clock countdown that gates payment on expiry" \
  frontend/src/hooks frontend/src/components/CountdownTimer.tsx frontend/src/components/QuoteJourney.tsx \
  frontend/src/components/PremiumBreakdown.tsx
commit "feat(frontend): add medical declaration and double-click-safe payment forms" \
  frontend/src/components/MedicalDeclarationForm.tsx frontend/src/components/PaymentForm.tsx
commit "feat(frontend): add quote page, policy confirmation and error pages" \
  frontend/src/app/quote frontend/src/components/PolicyConfirmation.tsx \
  frontend/src/app/not-found.tsx frontend/src/app/error.tsx

# Anything left over (e.g. files you added later) is reported, not silently dropped.
if [ -n "$(git status --porcelain)" ]; then
  echo "WARNING: uncommitted files remain:" >&2
  git status --short >&2
fi

git checkout -q main
echo
echo "Done. Branches:"; git branch --list
echo "Next: scripts/setup-github.sh"
