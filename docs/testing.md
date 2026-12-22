# PulseDesk — Testing Strategy

Tooling: **Vitest** (Jest-compatible API) + **Supertest** for HTTP assertions,
run from the monorepo root.

## Running tests

```bash
npm test                       # everything: tests/ + server/src/*.test.ts
npm run test:server            # server workspace only (vitest run in server/)
RUN_DB_TESTS=1 npm test        # + live database integration suite (local Supabase required)
npx vitest run tests/alert-engine.test.ts   # single file
```

Root `vitest.config.ts` includes `tests/**/*.test.ts` and
`server/src/**/*.test.ts` with `environment: node`.

## Layout

| Location | Contents |
|----------|----------|
| `server/src/app.test.ts` | API surface: health, auth matrix, 404s, agent-secret handling, validation-before-auth, rate limiting |
| `server/src/**/*.test.ts` | unit tests colocated with services |
| `tests/shared-validation.test.ts` | shared Zod schema behaviour (defaults, bounds, coercion) |
| `tests/alert-engine.test.ts` | `detectBreaches` threshold matrix, probe vs agent alert types, analytics range helpers |
| `tests/ticket-service.test.ts` | role scoping of ticket queries, SLA due-date fallback, access-control helper |
| `tests/api-authorization.test.ts` | protected-route × method matrix, auth precedence over validation |
| `tests/integration.db.test.ts` | **opt-in** end-to-end flow against a live Supabase (skip by default) |

## Deterministic environment

Tests never need a database. Each suite that imports the Express app forces a
known environment **before module import** using `vi.hoisted`:

```ts
vi.hoisted(() => {
  process.env.SUPABASE_URL = '';
  process.env.SUPABASE_ANON_KEY = '';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  process.env.MONITORING_AGENT_SECRET = 'test-agent-secret';
});
import { app } from '../server/src/app';
```

`dotenv` never overrides pre-set keys, so these values win regardless of whether a
developer `.env` exists. Unauthenticated requests short-circuit with 401;
agent requests with an invalid payload fail validation (400) before any DB access;
valid payloads reach `requireAdmin()` and return 503 ("Database is not configured").

## What is covered

1. **HTTP contract** — status codes and error shapes for every protected route
   family; malformed JSON; unknown routes.
2. **Security ordering** — authentication always precedes input validation, so
   unauthenticated callers never receive schema information.
3. **Validation** — shared Zod schemas (the same code web/mobile use): defaults,
   bounds, enum membership, coercion of query strings, file-size and MIME limits.
4. **Alert engine** — pure-function matrix: each threshold breach type, severity,
   exact-boundary behaviour (`>=`), `SERVER_DOWN` vs `WEBSITE_DOWN` chosen by metric
   source, API-latency alerting, recovery clearing.
5. **Authorization helpers** — ticket visibility scoping per role, SLA fallback,
   audit-friendly behaviour on missing database.
6. **Rate limiting** — sustained request bursts eventually return 429.
7. **Database integration (opt-in)** — full lifecycle against local Supabase:
   signup → profile → ticket create → comment → history → role-restricted patch
   (employee cannot change status) → non-admin delete rejected → cleanup.

## Writing new tests

* Vitest imports (`describe/it/expect/vi`), no Jest globals.
* One concern per test; names describe behaviour ("returns 401 when no bearer token
  is sent").
* Assert status codes and stable error fields (`body.error`), never volatile
  timestamps/ids.
* Suites must stay independent — no shared mutable state between files.
* Anything requiring external infrastructure goes behind `RUN_DB_TESTS=1`
  (`describe.skipByDefault`-style guard) so CI stays green.

## Web & mobile

* **Web**: `npm run build --workspace=@pulsedesk/web` is the enforced gate — it
  runs `tsc --noEmit` over the whole app (strict mode) before `vite build`, so
  type regressions fail the build.
* **Mobile**: `npx tsc --noEmit` inside `apps/mobile` type-checks the Expo app
  against the same shared types.

These gates are wired into `npm run typecheck` / `npm run build` at the root and
can be added to CI as a first step:

```yaml
- run: npm ci
- run: npm run typecheck
- run: npm test
```
