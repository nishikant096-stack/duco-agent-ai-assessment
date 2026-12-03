# Security, PII, monitoring & performance

## PII / sensitive-data redaction (mandatory)
- `backend/src/common/pii-redactor.ts` - pure, dependency-free, unit-tested (`pii-redactor.spec.ts`).
- Detects: e-mail, URL, payment card (Luhn-validated), PAN, Aadhaar, SSN, phone numbers, IPv4,
  date-like strings (DOB), and token/API-key-looking strings (`tok_`, `sk_`, `ch_` ...).
- Applied in `QuoteService.declareMedical()` to the free-text `additionalDetails` **before it is
  persisted**. Only the redacted text and a redaction *count* are stored (`additionalDetailsRedactions`);
  the raw text never reaches the database or logs.
- Access logs never include bodies, headers or query strings; metric labels are PII-free route templates.
- Verification: `npm test` -> `pii-redactor.spec.ts` (7 cases incl. false-positive guards).
- Limits (be honest): regex redaction is best-effort. It does not detect names/addresses (needs NER),
  and is not a substitute for encryption at rest + access control for the medical declaration.

## Monitoring / observability
| Endpoint | Purpose |
|---|---|
| `GET /api/v1/health` | liveness (no dependencies) |
| `GET /api/v1/health/ready` | readiness: DB round-trip + latency (503 if down) |
| `GET /api/v1/metrics` | Prometheus text format |

Metrics: `http_requests_total{method,route,status}`, `http_request_duration_seconds` (histogram),
`checkout_total{outcome}`, `payment_refunds_total`, `reconciliation_required_total` (**alert on > 0**),
`rate_limited_total`, `domain_events_total{event,result}`, process uptime/memory.
Every response carries `X-Request-Id` and `Server-Timing`; slow (>1.5 s) and 5xx requests log at WARN
as one structured JSON line.

## Performance
- Payment (network) call is outside the DB transaction; short transactions with explicit timeouts.
- Indexed lookups (`status, expires_at`), tiny JSON bodies (10 kb limit), `no-store` caching on personal data.
- Latency histogram + Server-Timing make regressions visible. Rate limiter protects checkout.

## Asynchronous execution
`DomainEvents` emits `policy.issued` **after commit**, handlers run on a later tick with error isolation
and metrics - a slow/failing e-mail/CRM consumer can never delay or fail checkout.
Production path: transactional outbox table + worker.

## Simulation options (local only)
| Token | Simulates |
|---|---|
| `tok_visa` | success |
| `tok_declined` | card declined (402, replayable) |
| `tok_gateway_error` | provider outage (502, safe retry) |
| `tok_slow` | +4 s provider latency (double-click window) |
| `tok_flaky` | fails once, succeeds on retry with the same key |
| `tok_db_failure` | DB failure *after* charge -> rollback + automatic refund (needs `SIMULATION_ENABLED=true`) |

## Credentials / secrets audit
Scanned the whole repo: **no real credentials**. Findings:
- `careshield/careshield` Postgres user/password in `docker-compose.yml`, `ci.yml`, `.env.example`: throw-away
  local/CI database on tmpfs - not a secret. `docker-compose.yml` now reads `${POSTGRES_PASSWORD:-careshield}`.
- `.env` files are git-ignored (only `*.example` committed); `.gitignore` additionally blocks keys/certs/`.npmrc`.
- `scripts/scan-secrets.sh` (AWS/GitHub/Stripe/Slack/Google keys, private keys, JWTs, DB URLs with passwords,
  tracked `.env`) runs in the **pre-push hook** and in **CI**.
- Only the reviewer's GitHub *username* appears in scripts/docs (needed for the invite). Do not commit
  any `gh` token; `gh auth login` stores it in your OS keychain, not in the repo.
