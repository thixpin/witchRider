# Contract: Deployment pipeline (FR-008, FR-023–FR-025)

Hosting: Cloudflare Pages, Free plan, project `witchrider`, production branch `main`, custom domain https://witchrider.thixpin.me. Decisions and alternatives: [research.md](../research.md) R-12–R-15.

## Workflow `.github/workflows/ci.yml`

| Job | Runs when | Needs | Does | Secrets |
|---|---|---|---|---|
| `checks` | every `pull_request` to `main`; every push to `main` | none | `npm ci` → lint → typecheck → unit tests → build → `scripts/check-pages-limits.mjs dist` → upload `dist` artifact | none |
| `e2e` (3 shards) | same as `checks`, in parallel | none | `npm ci` → Playwright Chromium install → `npm run test:e2e -- --shard=<n>/3` | none |
| `verify` | same as `checks` | `checks`, `e2e` (runs always) | fails unless `checks` and every `e2e` shard succeeded; this is the required status check | none |
| `deploy-preview` | `pull_request` whose head repository is this repository | `verify` | download `dist` → `npx wrangler pages deploy dist --project-name=witchrider --branch=<head branch>` → comment preview URL on the PR | `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID` |
| `deploy-production` | push to `main` | `verify` | download `dist` → `npx wrangler pages deploy dist --project-name=witchrider --branch=main` → `BASE_URL=https://witchrider.thixpin.me npm run test:smoke` | same, from GitHub environment `production` |

## Guarantees

1. Nothing deploys unless `verify` passed for the same commit (so lint, typecheck, unit, e2e and the Pages-limit check all passed), and the deployed files are exactly the `dist` artifact that `checks` built.
2. Pull requests from forks run `verify` only; they never receive secrets or deploy.
3. Workflow permissions default to `contents: read`; the preview job additionally gets `pull-requests: write` to comment. All actions are pinned to commit SHAs. Wrangler comes from the lockfile.
4. `concurrency` groups keyed on `github.ref` with `cancel-in-progress: true` for checks, each e2e shard and previews; production deploys use group `deploy-production` without cancelling a deploy already in progress.
5. A failed or cancelled deploy leaves the previous deployment live (Pages switches deployments atomically). Rollback is done from the Pages dashboard without a rebuild.
6. The pipeline never creates or changes the Pages project, custom domain, DNS records or account settings. Those are one-time owner actions in `docs/deployment.md`.

## Credentials

| Name | Where | Scope |
|---|---|---|
| `CLOUDFLARE_API_TOKEN` | GitHub repository secret (previews) and `production` environment secret | Custom API token: *Account → Cloudflare Pages → Edit*, this account only. No zone or DNS permissions. |
| `CLOUDFLARE_ACCOUNT_ID` | GitHub repository secret and `production` environment secret | Identifier only |

No credentials in the repository, `wrangler.toml`, build output or logs.

## Response headers (`public/_headers` → `dist/_headers`)

As listed in research.md R-12. The smoke test (`tests/smoke/deployed.spec.ts`) asserts on every production deploy:

- HTTPS with a valid certificate; `http://` → `https://` redirect
- `Content-Security-Policy` with `connect-src 'self'`
- `Permissions-Policy` allowing `camera` for `self` only
- `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`
- `.wasm` served as `application/wasm`; model file returns 200
- `/assets/*` served with `immutable` caching
- menu reachable with no console errors

## Free-tier limits checked in CI

`scripts/check-pages-limits.mjs dist` fails the build when `dist/` has more than 20,000 files or any file larger than 25 MiB (Cloudflare Pages Free limits; re-confirm the values in `docs/deployment.md` at setup).
