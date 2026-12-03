# CareShield Max - D2C Health Insurance Buy Journey

A full-stack implementation of a three-step online insurance purchase:

1. **Premium calculation & quote lock** - deterministic premium, locked for exactly 15 minutes.
2. **Medical declaration** - structured disclosure + eligibility decision.
3. **Instant bind & issue** - mock payment, atomic state change, policy number issued.

| Layer | Tech |
|-------|------|
| Frontend | Next.js 15 (App Router, React 19 Server Components + Server Actions), Tailwind CSS |
| Backend | NestJS 10, class-validator, Prisma 5 |
| Database | PostgreSQL 16 (ephemeral, tmpfs-backed via Docker) |
| Payments | Mock payment client behind an interface (`PAYMENT_CLIENT`) |

> Walking through this for the assessment? Read **[docs/EXPLANATION.md](docs/EXPLANATION.md)** - it explains every design decision per task and lists likely interview questions.

## Architecture

```mermaid
flowchart LR
  B[Browser] -->|HTML + RSC payload| N[Next.js server]
  N -->|Server Actions / RSC fetch<br/>API_BASE_URL is server-only| A[NestJS API /api/v1]
  A --> P[(PostgreSQL)]
  A -->|charge / refund| G[Mock payment gateway]
```

### Quote state machine

```mermaid
stateDiagram-v2
  [*] --> QUOTE_GENERATED: POST /quote
  QUOTE_GENERATED --> MEDICAL_DECLARED: POST /quote/:id/medical-declaration (eligible)
  MEDICAL_DECLARED --> PREMIUM_PAID: checkout (inside DB transaction)
  PREMIUM_PAID --> POLICY_ISSUED: checkout (same transaction)
  POLICY_ISSUED --> [*]
```

### Checkout sequence

```mermaid
sequenceDiagram
  participant C as Client
  participant API as NestJS
  participant DB as PostgreSQL
  participant PG as Payment gateway
  C->>API: POST /checkout (Idempotency-Key)
  API->>DB: INSERT idempotency key (owner election)
  API->>DB: read quote, validate state + expiry
  API->>PG: charge (key = quote:<id>)
  API->>DB: BEGIN; CAS status; INSERT policy; UPDATE quote; store response; COMMIT
  alt transaction fails after charge
    API->>PG: refund (compensation)
  end
  API-->>C: 201 policy (replayed verbatim on retry)
```

## Quick start

Prerequisites: Node 20+, Docker.

```bash
# 1. Ephemeral Postgres (data is wiped when the container stops)
docker compose up -d

# 2. Backend  ->  http://localhost:4000/api/v1
cd backend
cp .env.example .env
npm install              # also runs `prisma generate`
npx prisma migrate deploy
npm run start:dev

# 3. Frontend (new terminal)  ->  http://localhost:3000
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Run the tests / checks:

```bash
cd backend  && npm test && npm run typecheck
cd frontend && npm run typecheck
```

### Trying the edge cases in the UI

On the payment step choose the **test payment method**:

| Method | Result |
|--------|--------|
| Visa ending 4242 | success -> policy issued |
| Card that is declined | `402 PAYMENT_DECLINED`, nothing persisted |
| Payment provider outage | `502 PAYMENT_GATEWAY_ERROR`, safe to retry with the same key |

Click **Pay** several times quickly - only one charge and one policy are created. Wait 15 minutes (or set `expires_at` earlier in the DB) to see the expiry gate.

## API

Base path: `/api/v1/insurance`

| Method | Path | Purpose |
|--------|------|---------|
| POST | `/quote` | `{ age, hasPreExistingConditions }` -> locked quote (`201`) |
| GET | `/quote/:id` | Quote with `remainingMs`, `serverTime`, `policy` |
| POST | `/quote/:id/medical-declaration` | Structured declaration -> `MEDICAL_DECLARED` (or `422 NOT_ELIGIBLE`) |
| POST | `/checkout` | `{ quoteId, paymentToken }` + header `Idempotency-Key` -> policy (`201`) |

Example:

```bash
curl -s -X POST localhost:4000/api/v1/insurance/quote \
  -H 'Content-Type: application/json' \
  -d '{"age":52,"hasPreExistingConditions":true}'
# premium.total => "20000.00" (10,000 base + 5,000 age loading + 5,000 condition loading)

curl -s -X POST localhost:4000/api/v1/insurance/checkout \
  -H 'Content-Type: application/json' -H 'Idempotency-Key: 7f1c2c0e-aaaa-4bbb-8ccc-123456789abc' \
  -d '{"quoteId":"<id>","paymentToken":"tok_visa"}'
```

Errors always carry a stable machine-readable `code` (`QUOTE_EXPIRED`, `NOT_ELIGIBLE`, `PAYMENT_DECLINED`, `IDEMPOTENCY_KEY_REUSED`, ...) - see `backend/src/common/error-codes.ts`.

## Repository layout

```
backend/
  prisma/                 schema.prisma + SQL migration (NUMERIC(10,2), CHECK constraints)
  src/insurance/          controller, quote + checkout + idempotency services,
                          premium calculator, eligibility rules, state machine, DTOs
  src/payment/            PaymentClient interface + MockPaymentClient
frontend/
  src/app/                pages, layout, Server Actions (actions.ts)
  src/components/         QuoteForm, QuoteJourney, CountdownTimer, PaymentForm, ...
  src/hooks/useCountdown  server-clock-based countdown
docs/                     EXPLANATION.md, GIT_WORKFLOW.md
scripts/                  git hooks, bootstrap-git.sh, setup-github.sh
```

## Git workflow (assessment rules)

- Private repo `duco-agent-ai-assessment`; collaborator `shreyashegde2891` has access.
- **No direct commits to `main`** - work happens on `feature/*` branches and lands through Pull Requests.
- **Semantic commits** (`feat(scope): ...`) enforced locally by `scripts/hooks/commit-msg` and in CI.

Step-by-step instructions: [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md).

## Known limitations / next steps

- `package-lock.json` files are not committed in this generated snapshot - run `npm install` once and commit them (CI currently uses `npm install`; switch to `npm ci` afterwards).
- Idempotency rows are never purged - add a scheduled job deleting rows older than 24-48h.
- Payment is mocked; a real gateway adapter would implement `PaymentClient` and verify webhooks.
- No authentication: quote IDs are unguessable UUIDs, but a production system needs an owner/session check.


## Security, PII, monitoring, async & simulation
See [docs/SECURITY_AND_MONITORING.md](docs/SECURITY_AND_MONITORING.md): PII redaction of free text,
`/health`, `/health/ready`, `/metrics`, request IDs, rate limiting, async domain events, payment/DB failure
simulation tokens and the secrets audit (`bash scripts/scan-secrets.sh`).
