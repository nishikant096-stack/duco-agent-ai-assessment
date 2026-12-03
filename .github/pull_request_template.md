## What & why
<!-- One or two sentences: what changes and which assessment task it covers (e.g. Task 4.2). -->

## Approach / design decisions
<!-- Trade-offs, alternatives rejected. -->

## How to test
```bash
# e.g.
docker compose up -d
cd backend && npm test
```

## Checklist
- [ ] Branch is a feature branch (not `main`); no direct commits to `main`
- [ ] Commits follow Conventional Commits (`feat(scope): ...`)
- [ ] Money uses `NUMERIC(10,2)` / decimal strings - no floats
- [ ] Tests added or updated
- [ ] No secrets committed (`.env` is git-ignored)
