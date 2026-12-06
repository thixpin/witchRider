# Deployment

WitchRider is a static site on **Cloudflare Pages (Free plan)**: project `witchrider`, production branch `main`, custom domain **https://witchrider.thixpin.me**. GitHub Actions tests every change and deploys the exact `dist/` it tested with Wrangler (Direct Upload). See `specs/001-witchrider-mvp/contracts/deployment.md` and research R-12–R-15.

## Pipeline (`.github/workflows/ci.yml`)

| Job | When | What |
|---|---|---|
| `checks` | pull requests to `main` and pushes to `main` | `npm ci` → lint → typecheck → unit → build → `scripts/check-pages-limits.mjs dist` → upload `dist` |
| `e2e` | same, 3 parallel shards | Playwright e2e, one shard per runner (software WebGL is too slow for several pages on one runner) |
| `verify` | same | gate: passes only when `checks` and all `e2e` shards passed; the required status check |
| `deploy-preview` | pull requests from this repository | deploys `dist` to `https://<branch>.witchrider.pages.dev` and comments the URL on the PR |
| `deploy-production` | push to `main` (environment `production`) | deploys `dist` to production, then `npm run test:smoke` against https://witchrider.thixpin.me |

Nothing deploys unless `verify` passed. Fork pull requests never get secrets. A failed deploy leaves the previous deployment live.

## Free plan limits (checked 2026-12-05, https://developers.cloudflare.com/pages/platform/limits/)

- 20,000 files per site, 25 MiB per file: enforced in CI by `scripts/check-pages-limits.mjs` (current build: 7 files, ~21.8 MB; largest is the 14.9 MB WASM).
- 500 builds per month, 100 custom domains per project. Direct Upload deploys do not use Cloudflare builds; superseded CI runs are cancelled.
- Static requests and bandwidth are free. Do not enable Pages Functions, Workers, KV/R2/D1, Web Analytics, Zaraz or paid add-ons ($0/month, and no telemetry by design).

## One-time setup (account owner)

These are owner actions; CI never creates or changes the project, domain or DNS.

1. **Pages project**: `npx wrangler pages project create witchrider --production-branch=main` (or in the dashboard: Workers & Pages → Create → Pages → Direct Upload).
2. **API token**: custom token with only *Account → Cloudflare Pages → Edit* for this account; no zone or DNS permissions.
3. **GitHub**: secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` as repository secrets (previews) and in the `production` environment (production). Optionally restrict the `production` environment to the `main` branch.
4. **Custom domain** `witchrider.thixpin.me`: in the Pages project → *Custom domains* → *Set up a domain*, **before** creating DNS records.
   - If `thixpin.me` is a Cloudflare zone, Cloudflare creates the proxied `CNAME witchrider → witchrider.pages.dev`.
   - Otherwise add `CNAME witchrider → witchrider.pages.dev` at your DNS provider and wait for Pages to show the domain as active.
5. **HTTPS**: the certificate is issued and renewed automatically. On a Cloudflare zone, turn on *Always Use HTTPS* and set minimum TLS to 1.2. HSTS and the other security headers come from `public/_headers`.
6. Optional: redirect `witchrider.pages.dev` to the custom domain with a free Bulk Redirect.
7. **GitHub repository rules** (set 2026-12-05): default branch `main`; `main` is protected (changes only by pull request, required status check `verify` on an up-to-date branch, conversations resolved, no force-push or deletion; admins may override in an emergency); environment `production` deploys only from `main`.

## Manual deploy and rollback

- Manual deploy (owner only, after `npm run build`): `CLOUDFLARE_API_TOKEN=… CLOUDFLARE_ACCOUNT_ID=… npm run deploy`. Prefer merging to `main` so the tested pipeline deploys.
- Smoke test any deployment: `BASE_URL=https://witchrider.thixpin.me npm run test:smoke`.
- Rollback: Pages dashboard → project → *Deployments* → pick an earlier production deployment → *Rollback*. No rebuild needed.

## Status

See `docs/implementation-status.md` for what has actually been deployed and verified.

## Monitoring visitors (no telemetry)

The site ships no analytics script, cookies or beacon (constitution: privacy; Cloudflare Web Analytics stays disabled).
Approximate daily and weekly visitors come from Cloudflare's server-side traffic counts, which need no code:

1. Cloudflare dashboard → zone `thixpin.me` → **Analytics & Logs → Traffic** (HTTP traffic).
2. Filter **Host equals `witchrider.thixpin.me`**.
3. Set the time range to **Previous 24 hours** (daily) or **Previous 7 days** (weekly) and read **Unique visitors**.

Limits: unique visitors are counted by IP address, so they are approximate; there is no live "current players" view.
The Pages project's own metrics show requests per deployment only.
