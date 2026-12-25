# PulseDesk — Deployment Guide

## Overview

| Component | Suggested host | Notes |
|-----------|----------------|-------|
| Database + Auth + Storage + Realtime | Supabase (hosted project) | run migrations via CLI or SQL editor |
| API (`server/`) | Render / Railway / Fly.io / VPS (Node 20+) | needs long-lived process for Socket.IO + jobs |
| Web (`apps/web`) | Vercel / Netlify / Cloudflare Pages / any static host | built SPA; needs API URL at build time |
| Mobile (`apps/mobile`) | EAS Build → TestFlight / Play Store / Expo Go | uses production API URL |

## 1. Supabase (hosted)

1. Create a project; note **Project URL**, **anon key**, **service_role key**.
2. Apply migrations in order with the CLI:
   ```bash
   supabase link --project-ref <ref>
   supabase db push
   ```
   (or paste `supabase/migrations/*.sql` into the SQL editor, then `seed.sql`
   if demo data is wanted).
3. **Authentication → Providers → Email**: disable "Confirm email" for quick
   demos or keep it on for production; add your web domain to
   **Authentication → URL configuration → Redirect URLs** (`https://app.example.com/reset-password`).
4. Storage: bucket `ticket-attachments` is created by migration 1 (private).
5. Realtime: migration 2 adds `notifications` to the `supabase_realtime`
   publication automatically.

## 2. API

Environment variables (server-only, see `.env.example`):

```
SUPABASE_URL=https://<ref>.supabase.co
SUPABASE_ANON_KEY=<anon>
SUPABASE_SERVICE_ROLE_KEY=<service-role>   # secret!
MONITORING_AGENT_SECRET=<long random>
WEB_ORIGIN=https://app.example.com
PORT=4000
```

Deploy (example, Render):

```bash
# build command
npm ci && npm run build --workspace=@pulsedesk/server
# start command
npm run start --workspace=@pulsedesk/server   # tsx src/server.ts
```

* Expose the port (`PORT`) and use HTTPS at the proxy; Socket.IO works through
  standard HTTP/1.1 upgrades.
* Verify process health with `GET /health`, then verify database connectivity
  with `GET /ready` → `{"ok":true,"database":"ready","auth":"configured"}`.
  `/health` is intentionally independent of database connectivity so the
  process can still be diagnosed when the database is unavailable.
* Background jobs start automatically; disable with `ENABLE_LOCAL_COLLECTOR=false`
  / `ENABLE_PROBES=false` if the host's metrics are not meaningful.
* Graceful shutdown on SIGTERM/SIGINT is built in.

## 3. Web

```bash
# build-time env (Vite inlines these)
VITE_SUPABASE_URL=https://<ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon>
VITE_API_URL=https://api.example.com

npm ci
npm run build --workspace=@pulsedesk/web   # tsc --noEmit && vite build
# output: apps/web/dist → upload to your static host
```

Static-host checklist:

* SPA fallback: all routes rewrite to `index.html`.
* Add the deployed origin to Supabase **Redirect URLs** and to the API's
  `WEB_ORIGIN` (CORS).
* Never bake any `*_SERVICE_ROLE_*` variable into the web build — Vite only
  exposes `VITE_*` names by design; keep secrets out of that prefix.

## 4. Mobile

```bash
cd apps/mobile
# set EXPO_PUBLIC_SUPABASE_URL / EXPO_PUBLIC_SUPABASE_ANON_KEY / EXPO_PUBLIC_API_URL
npx eas build --platform all        # requires eas-cli + an Expo account
npx eas submit --platform all       # app stores
```

* `app.json` carries name/slug/version/icons; bump versions per release.
* Push: `src/services/push.ts` configures `expo-notifications` for foreground +
  background local notifications from live socket/Realtime events. To deliver
  silent remote pushes, register device tokens with a push provider (the API does
  not yet expose a token-registration endpoint).

## 5. Monitoring the deployment itself

* Point uptime monitoring at `GET /health`.
* Ship API logs (stdout JSON recommended) to your log aggregator; errors are
  logged with context by the central error handler.
* Watch `audit_logs` for suspicious `admin.*` actions.

## 6. Production hardening checklist

- [ ] HTTPS everywhere (proxy → API, Supabase URL, web origin).
- [ ] Strong `MONITORING_AGENT_SECRET` (≥32 random bytes) rotated periodically.
- [ ] Supabase "Confirm email" enabled; password min length enforced by Supabase.
- [ ] `WEB_ORIGIN` contains only real domains (no `*`).
- [ ] Rate limits reviewed for your user count (`server/src/middleware/rateLimit.ts`).
- [ ] Database backups enabled (Supabase daily backups / PITR on paid tiers).
- [ ] `npm ci` + `npm run typecheck` + `npm test` in CI before every deploy.
- [ ] Demo seed data removed (skip `seed.sql`) for a real production database.
- [ ] Metrics retention tuned (`METRIC_RETENTION_HOURS`) to your volume.

## 7. Git & GitHub workflow

```bash
git init
git add .
git commit -m "feat: PulseDesk enterprise IT service desk and observability suite"
git branch -M main
git remote add origin https://github.com/<username>/<repository>.git
git push -u origin main
```

Recommended CI (`.github/workflows/ci.yml`):

```yaml
name: CI
on: [push, pull_request]
jobs:
  build-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci
      - run: npm run typecheck
      - run: npm test
```
