# Assessment walkthrough - how to explain this solution

Use this as a speaking script. Each section = **what the task asked → what I built → why → where in the code**.

---

## 0. The 30-second pitch

> "A three-step buy journey - quote, medical declaration, payment - modelled as a finite state machine in PostgreSQL. The API is NestJS with Prisma; money is `NUMERIC(10,2)` and never touches a float. A quote is locked for exactly 15 minutes and the expiry is enforced on the **server**, with the browser countdown driven by server time. Checkout is the hard part: it is atomic, idempotent via an `Idempotency-Key` stored in Postgres, and compensates with a refund if the database fails after the money moved."

Key principle to repeat: **the UI is convenience, the server is the security boundary, the database is the last line of defence.** Every rule is enforced at more than one layer.

---

## Phase 1 - Database schema & state management

### Task 1.1 - `quotes` ↔ `policies` + state machine
- `backend/prisma/schema.prisma`: `Quote` (1) → (0..1) `Policy`.
- `QuoteStatus` is a Postgres **enum**: `QUOTE_GENERATED → MEDICAL_DECLARED → PREMIUM_PAID → POLICY_ISSUED`.
- `policies.quote_id` is **UNIQUE** → one quote can never produce two policies, even if application code has a bug.
- Legal transitions live in one table in `quote-state-machine.ts` (`QUOTE_TRANSITIONS`), with `assertTransition()` guards. Unit-tested exhaustively (every from/to pair).

**Why an enum, not free strings?** The database rejects invalid states. **Why a transition table?** Illegal jumps (paying before declaring health) are impossible to add by accident.

### Task 1.2 - precision money + timestamps
- All money columns are `DECIMAL(10,2)` = `NUMERIC(10,2)`. Floats cannot represent 0.1 exactly; in finance that is a bug class, so we avoid it entirely.
- In code, the calculator works in **integer paise** and returns decimal **strings** (`"15000.00"`). Prisma accepts strings for Decimal, the API returns strings, the frontend only formats them for display.
- Timestamps are `TIMESTAMPTZ(3)` (`created_at`, `updated_at`, `expires_at`) - timezone-safe.
- The SQL migration (`prisma/migrations/20261202000000_init/migration.sql`) also adds **CHECK constraints**: age 18-99, premiums ≥ 0, `total = base + loadings`, `expires_at > created_at`. Bad data is rejected even by someone writing SQL by hand.
- The premium **breakdown** is stored, so a quote is deterministic even if pricing rules change later.

---

## Phase 2 - Transactional core & premium engine

### Task 2.1 - `POST /api/v1/insurance/quote`
- Global prefix `api/v1` in `main.ts`; controller is `@Controller('insurance')`.
- **Strict validation**: `ValidationPipe({ whitelist, forbidNonWhitelisted, transform })` + `CreateQuoteDto` (`@IsInt @Min(18) @Max(99)`, `@IsBoolean`). Unknown fields → 400; `"true"` for a boolean → 400 (no silent coercion).

### Task 2.2 - pricing rules (`premium.calculator.ts`)
| Rule | Implementation |
|------|----------------|
| Base ₹10,000 | `basePremiumPaise = 1_000_000` |
| `age > 45` → +50% | strictly greater - 45 pays no loading, 46 does (boundary tested) |
| pre-existing → +₹5,000 flat | `preExistingLoadingPaise = 500_000` |
| Total | base + age loading + condition loading |

It is a **pure function** (no clock, no DB) → trivially unit-testable and deterministic. Example: age 52 + conditions = ₹10,000 + ₹5,000 + ₹5,000 = **₹20,000**.

### Task 2.3 - 15-minute quote lock (`quote.service.ts`)
```ts
const now = new Date();
const expiresAt = new Date(now.getTime() + 15 * 60 * 1000);
// created_at = now, expires_at = expiresAt  -> exactly 15 minutes apart
```
One timestamp feeds both columns. Expiry is then enforced **server-side** in the medical declaration (`expiresAt: { gt: now }` inside the update's WHERE) and again in checkout **before any money moves**.

### Medical declaration (step 2)
`POST /quote/:id/medical-declaration` → structured DTO → `evaluateEligibility()` (pure rules, tested). Ineligible → `422 NOT_ELIGIBLE` with reasons, state unchanged. Eligible → **compare-and-set** `updateMany({ where: { id, status: 'QUOTE_GENERATED', expiresAt > now } })`; `count !== 1` means someone raced us → `409`.

---

## Phase 3 - Next.js frontend

### Task 3.1 - accessible UI, secure posting
- RSC + **Server Actions** (`app/actions.ts`). The browser never calls NestJS directly: `lib/api.ts` is `server-only`, so `API_BASE_URL` is never shipped to the client and there is no CORS/token exposure.
- Accessibility: real `<label>`s, `fieldset/legend` for radio groups, `aria-invalid` + `aria-describedby` for errors, `role="alert"` for failures, visible focus ring, skip link, `aria-busy`, `motion-reduce` on the spinner.
- Server actions re-validate input (never trust the client), then the API validates again.

### Task 3.2 - countdown from `expires_at`
`hooks/useCountdown.ts`:
- The API returns `remainingMs = expires_at − server_now`.
- The client counts down with `performance.now()` (monotonic).
- **Why not `expires_at − Date.now()`?** A user with a wrong system clock (or one who changes it) could extend the lock. Using server-computed remaining time removes clock skew; only network latency remains.
- At zero: `CountdownTimer` shows a `role="alert"` panel with **"Recalculate premium"**, and both forms receive `disabled` → the pay button is disabled.
- The countdown is UX only: if the user bypasses the UI, the server returns `410 QUOTE_EXPIRED`.
- Screen readers: the ticking clock is `aria-live="off"`; a separate polite region updates once a minute.

### Task 3.3 - loading state, no double clicks
`PaymentForm.tsx` uses **`useActionState`** (React 19): its third value `isPending` is true for the whole Server Action. While pending: button disabled + spinner + "Processing payment…", fieldset disabled, `aria-busy`.
Important line to say out loud: *"The disabled button is UX. The actual guarantee against double charging is the idempotency key on the server (Phase 4)."*

---

## Phase 4 - Atomic transactions & idempotency (`checkout.service.ts`)

### Flow
```
1 validate Idempotency-Key header
2 idempotency.begin()          -> INSERT key (PK) ; replay / 409 / 422 as needed
3 load quote, check state + expiry
4 payments.charge()            -> OUTSIDE the DB transaction
5 $transaction {               -> ATOMIC
     CAS: MEDICAL_DECLARED -> PREMIUM_PAID
     INSERT policy
     PREMIUM_PAID -> POLICY_ISSUED
     idempotency.complete(tx)  -> store response in the SAME transaction
  }
6 on failure: refund (compensation) + finalise/release the key
```

### Task 4.1 - atomic transaction & rollback
- `prisma.$transaction(async tx => ...)`: status change, policy insert and stored idempotent response commit **together or not at all**. If `policy.create` throws, the status update is rolled back.
- Inside, the state change is a **compare-and-set** (`updateMany WHERE status = 'MEDICAL_DECLARED'`), so two concurrent requests cannot both pass.
- **Why is the payment call outside the transaction?** Holding a DB transaction (and a pooled connection) open across a slow network call is an anti-pattern - it exhausts the pool and holds locks.
- **What if the DB fails after the charge succeeded?** A DB rollback cannot un-charge a card. So we run a **compensating action (saga pattern)**: refund. If the refund also fails we log `RECONCILIATION REQUIRED` for manual follow-up. We deliberately do **not** refund when we merely lost a race (another request owns that payment) - see `compensate()`.
- Tested in `checkout.service.spec.ts` ("refunds the charge when the database transaction fails after payment").

### Task 4.2 - idempotency strategy (`idempotency.service.ts`)
Client sends `Idempotency-Key: <uuid>`. Table `idempotency_keys` (`key` is the PRIMARY KEY).

| Situation | Behaviour |
|-----------|-----------|
| First request | INSERT succeeds → this request is the owner |
| Retry after success | stored response replayed (`201`, header `Idempotent-Replayed: true`), no second charge |
| Same key, different body | `422 IDEMPOTENCY_KEY_REUSED` (client bug - never guess) |
| Same key while first still running | `409 CHECKOUT_IN_PROGRESS` |
| Owner crashed mid-flight | lock older than 60 s can be taken over |
| Definitive 4xx (expired, declined) | stored and replayed |
| Transient 5xx (gateway down) | key released → retry is safe |

**Why a unique PK instead of "SELECT then INSERT"?** The check-then-insert pattern has a race window; the PK makes the database pick exactly one winner.

**Defence in depth against double charging (4 layers):**
1. UI disables the button while pending.
2. `Idempotency-Key` table (replays / blocks duplicates).
3. The payment provider call is keyed by `quote:<id>` - even two *different* client keys for the same quote cannot be charged twice.
4. `policies.quote_id UNIQUE` + CAS on `status`.

**Client side:** one key per payment *attempt*, generated in `PaymentForm`. After a *declined* payment a new key is generated (the decline is a final, replayable answer); after a network/provider error the same key is reused (safe).

---

## Likely interview questions

**Why Prisma?** Typed client, declarative schema, migrations, `$transaction`, Decimal support. Raw SQL for the CHECK constraints lives in the migration.

**Why integer paise + strings, not `Decimal.js` everywhere?** Zero dependencies in the pure function, exact, and the string maps 1:1 to `NUMERIC(10,2)`.

**Why is `expires_at` stored rather than computed from `created_at + 15 min`?** It is explicit, queryable/indexable (`@@index([status, expiresAt])`), and lets the validity window change later without rewriting history.

**What happens if two tabs pay at the same time?** One wins the CAS; the other gets `409`/replay. Payment provider is keyed by quote, so one charge.

**What about quote expiry during payment?** Checked before charging. If the quote expires while the (slow) charge is in flight we still issue - the customer already paid within the lock window; refusing would force a refund for a legitimately timed purchase.

**What would you add for production?**
- Auth/ownership on quotes; rate limiting; audit log of state changes.
- Purge job for `idempotency_keys` (24-48 h TTL).
- Real gateway adapter + webhook reconciliation instead of synchronous-only confirmation.
- Outbox pattern to emit "PolicyIssued" events reliably.
- Integration tests against a real Postgres (the CI already provides one) for concurrency scenarios.
- Observability: structured logs with request/idempotency IDs, metrics on refunds/reconciliations.

**Why Server Actions instead of calling the API from the browser?** Secrets/URLs stay on the server, no CORS, progressive enhancement (forms work as native forms), and one less public attack surface.

**Why no `useOptimistic`?** Payment results must not be shown optimistically - claiming "policy issued" before it is would be wrong. The loading state is deliberately pessimistic.

---

## Testing summary

| File | What it proves |
|------|----------------|
| `premium.calculator.spec.ts` | rules, 45/46 boundary, stacking, determinism, formatting |
| `eligibility.spec.ts` | each underwriting rule + combined reasons |
| `quote-state-machine.spec.ts` | only the 3 forward steps are legal; terminal state |
| `mock-payment.client.spec.ts` | gateway idempotency incl. concurrent calls |
| `checkout.service.spec.ts` | happy path, replay, missing key, expired, wrong state, decline, **rollback + refund**, lost race → no refund |

## Honest limitations (say these before the reviewer finds them)
- The mock gateway keeps idempotency state in memory (lost on restart); a real provider persists it.
- Checkout/transaction behaviour is unit-tested with mocks; a true concurrency test against Postgres would be the next step.
- Branch protection on a private repo needs a paid GitHub plan; hook + PR process is the fallback.

---

## Extras (beyond the brief)
- **PII redaction** of free-text before persistence (`pii-redactor.ts`) - redacts e-mail, phone, card (Luhn), PAN, Aadhaar, SSN, IP, DOB.
- **Monitoring**: `/health`, `/health/ready`, Prometheus `/metrics`, `X-Request-Id`, `Server-Timing`, structured access logs without PII.
- **Performance/abuse protection**: rate limiter, 10 kb body limit, security headers, `no-store` on personal data.
- **Async execution**: post-commit `policy.issued` event, isolated from the customer's response.
- **Simulation tokens**: `tok_slow`, `tok_flaky`, `tok_db_failure` to demo double-click, retry and rollback+refund live.
- **Secrets hygiene**: `scripts/scan-secrets.sh` in pre-push hook and CI; no real credentials in the repo.
