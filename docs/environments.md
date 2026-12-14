# Environments: development, staging, production

RecipePrinter runs in three environments. Each has its own data, its own billing sandbox and its own
backend, and the code refuses to pair an environment with another one's backend. Nobody has to
remember which environment they're in.

| | Development | Staging | Production |
|---|---|---|---|
| What | `npm run dev`, CI, Playwright | Every Vercel **Preview** deployment, and `staging.recipeprinter.com` (branch `staging`) | Vercel **Production**, recipeprinter.com |
| Firebase | Local emulators, project `demo-recipeprinter` (default); the staging project with `npm run dev:staging` | `recipeprinter-staging` | `cookpilot-bbecb`, shared with the CookPilot iOS app |
| CookPilot functions | `e2e/stubs/cookpilot.mjs` | The RecipePrinter functions, deployed to `recipeprinter-staging` | Unchanged |
| RevenueCat | The staging project's sandbox key (optional) | **RecipePrinter Staging** RevenueCat project, sandbox only, its own webhook | Production project; its webhook never accepts sandbox purchases |
| Paid calls | None | No scraper key; OpenAI on a capped staging key; email only to an allowlist | Unchanged |
| PostHog, ad tags, Meta | Off | Off | On |
| Who can see it | This machine | Vercel Deployment Protection (signed-in team members), never indexed | Everyone |

Started 2026-12-07 (Amelia: new Firebase project, `staging.recipeprinter.com` plus previews, paid
calls off by default, separate RevenueCat project, guard tests as an explicit exception to the test
policy).

## How it's enforced

**The environment comes from `VERCEL_ENV`**, which Vercel sets: `production` is production,
`preview` is staging, anything else (unset locally and in CI) is development. Nobody types it.
`next.config.mjs` bakes it into the build as `NEXT_PUBLIC_APP_ENV`; `appEnvironment()` in
`lib/appEnvironment.ts` reads it.

**`lib/environmentGuard.mjs` holds the table** of what belongs to which environment (Firebase project,
Cloud Run hash, RevenueCat project, hostnames, a fingerprint of the production RevenueCat project's
public key) and `checkEnvironment`, which refuses:

- production with anything but `cookpilot-bbecb`, a RevenueCat sandbox key, the wrong RevenueCat
  project, or a backend URL that isn't production's;
- staging with anything but the staging project, a live RevenueCat key, any key of the production
  RevenueCat project, or a missing or non-staging parser or renderer URL;
- development with the production project, a live key, a production RevenueCat key, or a production
  backend URL. Unset is fine (CI builds), as are `demo-` emulator projects and staging.

It runs in three places:

1. `next.config.mjs`, on every build and every `next dev` start. A preview pointed at production
   data fails to build. A local `next dev` with production values in `.env.local` won't start.
2. `getFirebaseApp()` in `lib/firebase/client.ts`, before Firebase starts in a browser.
3. Server routes read the same environment variables the build checked; Vercel rebuilds on any
   variable change, so the build check covers them.

There's no switch to turn it off. Tests: `lib/environmentGuard.test.ts` sweeps every environment
against every other environment's values.

**The functions guard themselves too** (CookPilot `functions/src/recipePrinterEnvironment.ts`):

- Outside `cookpilot-bbecb`, a function container refuses to start if any setting names a production
  resource (project id, project number, Cloud Run hash, production RevenueCat project, the live
  site), or if Meta CAPI, server-side PostHog or the paid scraper is on.
- Sandbox purchases are only ever accepted outside production. The old
  `RECIPEPRINTER_ACCEPT_SANDBOX_EVENTS` escape hatch does nothing in production.
- Emailed sign-in codes outside production go only to `RECIPEPRINTER_EMAIL_ALLOWLIST`.
- The PDF renderer's `RECIPEPRINTER_ORIGIN` falls back to the live site only in production.
- `scripts/deploy-staging.sh` runs the same check against the merged `.env` files before deploying.
  Firebase loads `functions/.env` for every project, and today it holds production values (Meta
  CAPI on, the scraper key, the production RevenueCat project), so without this check they would
  have followed the code into staging.

Tests: CookPilot `src/__tests__/recipePrinterEnvironment.test.ts`.

**Scripts that change data** (`cookbook-diagnostic-copy`, `debug-inbox-*` with `--apply`,
`revenuecat-prune --confirm`) stop before writing to production unless `--production` is on the
command line (`scripts/productionWriteGate.mjs`). Reading needs no flag.

**Firebase CLI:** this repo's `.firebaserc` has `staging` and `production` aliases and no default, so
a bare `firebase deploy` goes nowhere. In CookPilot, `npm run deploy` in `functions/` no longer
targets the old `pageturner-951b4` default.

## Day to day

- **`npm run dev`** starts the emulators (`firebase.dev.json`, data kept in `.firebase-dev-data/`,
  Emulator UI on http://127.0.0.1:4001), the CookPilot stand-in, the PDF renderer and the app.
  Sign up with any email; imports return the stand-in's fixture recipe. Its ports differ from the
  e2e ports, so tests can run alongside. Without Java only the Auth emulator starts.
- **`npm run dev:staging`** runs against the real staging project from `.env.staging.local` (copy
  `.env.local.example`). Use it for Google sign-in, sandbox purchases and real imports.
- **`.env.local` holds no production values.** A plain `next dev` with production values refuses to
  start: replace its Firebase, RevenueCat and CookPilot lines with staging's, or delete them and use
  `npm run dev`. Since 2026-12-14 that includes the main checkout (Amelia's decision, closeout row 31):
  every `.env.local` on the Mac holds only the development OpenAI key, and `.env.staging.local` holds
  staging's values (`vercel env pull .env.staging.local --environment=preview`; Vercel's Preview
  environment *is* staging). Production values live only in Vercel and Secret Manager; to look one up,
  use the Vercel dashboard, never a local file.
- **Local keys live in the Keychain, not in files:** `openai-development` (the capped Development
  OpenAI key, also written into `.env.local` as `OPENAI_API_KEY`), `posthog-personal-api-key` (the
  read-only PostHog key behind `scripts/reliability-report.mjs` and `pricing-report.mjs`, read by
  `scripts/posthog-query.mjs`), `rp-staging-appcheck-debug-token`. Store one from the clipboard with
  `security add-generic-password -U -a "$USER" -s <service> -w "$(pbpaste)"`: the interactive prompt
  silently cuts input at 128 characters.
- **Previews are staging.** Every PR's preview, and `staging.recipeprinter.com`, read and write staging
  data only. Test a release there before merging.
- **Production is only for customers.** Nothing tests there. The daily monitor
  (`recipeprinter-monitor`) stays the one exception: it reads, renders a health check and signs in
  with its own account.

## Keeping staging and production alike

Same files, separate credentials, one command per environment, staging first.

- **Rules and indexes** (`firestore.rules`, `firestore.indexes.json` including TTL policies,
  `storage.rules`) live in this repo:
  `scripts/deploy-backend-config.sh staging`, check staging, then
  `scripts/deploy-backend-config.sh production`. Production refuses unless the same files went to
  staging from this machine first, and asks you to type the project id. `firestore.indexes.json` was
  exported from production on 2026-12-07; CookPilot's `Documentation/firestore.indexes.json` had
  already drifted (it lacks the TTL policies), so this file is now the source.
- **Functions** deploy from one CookPilot commit: `scripts/deploy-staging.sh`, check staging, then
  production as before (`deploy-parser.sh` for the parser, `npm run deploy:production` or the pdf
  codebase deploy).
- **`node scripts/env-drift-check.mjs`** (read-only, your own `gcloud` login) compares what's
  actually deployed: each environment's rules and indexes against this checkout, the RecipePrinter
  functions in both projects (present, runtime, and the names of their settings and secrets), App
  Check enforcement on the services the site calls, and, with `VERCEL_TOKEN` set, which Vercel variables exist for Production but not Preview. Exit code 1
  on any difference. Run it after every backend deploy.
- **RevenueCat products** are created in both projects with the same identifiers. When a product,

### Differences on purpose

The drift check reports every difference. These ones are meant to be there; anything else is drift.

| Difference | Why |
|---|---|
| Vercel `NEXT_PUBLIC_POSTHOG_KEY`, `INDEXNOW_SUBMIT_SECRET` production only (`INDEXNOW_KEY` on both, unused on staging) | Analytics and search submission mean nothing on a site nobody can find. The check skips them |
| Vercel `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` (v3) in production, `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY` in staging | Firebase stopped registering new v3 keys, so staging attests with reCAPTCHA Enterprise. Same App Check gate, different provider. The check reports it as one pair |
| Functions `RECIPEPRINTER_EMAIL_ALLOWLIST`, `RECIPEPRINTER_ORIGIN`, `VERCEL_PROTECTION_BYPASS` staging only | Staging emails only the allowlist, renders its own site, and gets past Vercel protection. The check skips them |
| A setting "only in staging" on a function production last deployed earlier | Firebase writes every declared setting into each function it deploys, and staging redeploys all of them from one commit while production deploys one function at a time. The check prints both deploy dates. Read it as age, then check whether that function's own code changed since. On 2026-12-09 `getImageImportQuota` (production 2026-10-10) and the two email-code functions (2026-10-20) lacked the Meta, PostHog and RevenueCat project settings for this reason alone. The quota function's code, helpers and limits were unchanged and it never calls RevenueCat; it reads the purchase mirror in Firestore |
| Values differ everywhere | Separate projects, keys, RevenueCat projects and sandboxes. The check compares names, never values |

### App Check

Production enforces App Check on Storage and Auth (sign-in): a request without a valid attestation
token is refused. Photo download URLs carry their own token and are let through; a URL without one
(as photo previews were built until 2026-12-09) is refused, in production only. Firestore isn't
enforced in either project.

Staging enforces Storage and Auth too (checked 2026-12-14). What that means:

- **PR previews can't attest.** The staging reCAPTCHA keys allow `staging.recipeprinter.com` and
  `localhost` only, so on a `*.vercel.app` preview sign-in and photo uploads would be refused. Test
  signed-in flows on `staging.recipeprinter.com` (the `staging` branch), which is where releases are
  tested already.
- **Automated browsers** can't pass reCAPTCHA. They use the staging web app's debug token
  "automated staging checks", which lives only in the macOS Keychain (service
  `rp-staging-appcheck-debug-token`), never in a file or a repository. Put it in that browser's
  `localStorage` under `rpStagingAppCheckDebugToken` without printing it: read it with
  `security find-generic-password -s rp-staging-appcheck-debug-token -w` and pass it straight to
  the browser (Playwright `addInitScript`, or a page script on `staging.recipeprinter.com`). Only a
  staging build reads it. Scripts that call staging directly exchange the same token at App Check's
  `exchangeDebugToken` and send the result as `X-Firebase-AppCheck`. To revoke it: App Check
  console, recipeprinter-staging, Manage debug tokens.
- **Not affected:** CI and `npm run dev` (emulators), `scripts/staging-seed.mts` and other admin
  scripts (the Admin SDK isn't subject to App Check), the production monitor (production only).

  entitlement or offering is added to production, add it to staging the same day.

## Spending limits

Budget alerts only email. These actually stop spending:

| Service | Limit | How it's enforced |
|---|---|---|
| Firebase / Google Cloud (staging) | $5 a month, then billing off | Budget on `recipeprinter-staging` publishing to Pub/Sub topic `staging-budget`; `infra/staging-budget-cap` detaches the project from billing when cost reaches the budget. Everything in staging stops until billing is re-attached by hand. Can't act on production |
| ScraperAPI / Scrapfly | None in staging | No key in staging; the functions guard refuses to start with one |
| OpenAI (photo imports) | Hard monthly limit on a staging-only OpenAI project | Set in OpenAI's project limits, which reject requests past the cap |
| Resend (emailed codes) | Allowlist only | Enforced in the function; an empty list sends nothing |
| RevenueCat / Stripe | Sandbox only | Staging's RevenueCat project has only a sandbox key, so no real card can be charged |
| Vercel | Nothing new | Previews already run on the existing project |
| Imports | Import meter runs in staging | Same allowance code as production, against staging data |

## Private and out of search

- Vercel Deployment Protection (Vercel Authentication) covers every preview and the staging domain.
  The staging PDF renderer gets through with Vercel's "Protection Bypass for Automation" token
  (`VERCEL_PROTECTION_BYPASS` in its staging settings).
- Every non-production response carries `X-Robots-Tag: noindex, nofollow` (`next.config.mjs`), and
  `robots.txt` disallows everything with no sitemap (`app/robots.ts`). Canonical URLs always name
  recipeprinter.com.
- PostHog and ad tags only start on the production hostnames (`isProductionRuntime()`), so staging
  never appears in analytics.

## Setting up staging (Amelia's part)

Nothing here touches production. Do the steps in order; tell me when each is done and I'll do the
part after it.

### 1. Firebase project

1. https://console.firebase.google.com → **Add project** → name **RecipePrinter Staging**. If the id
   `recipeprinter-staging` is taken, note the id you get (I'll update `lib/environmentGuard.mjs`,
   both `.firebaserc` files and the CookPilot guard). Turn **off** Google Analytics.
2. **Upgrade to Blaze** (needed for functions), on your existing billing account.
3. **Build → Authentication → Get started.** Enable **Email/Password**, **Google**, **Apple** (copy
   production's settings) and **Anonymous** (the app signs every visitor in anonymously first, so
   staging breaks without it). **Settings → Authorized domains**: add `staging.recipeprinter.com`.
   Google sign-in also needs `https://staging.recipeprinter.com/__/auth/handler` as an authorized
   redirect URI on the staging project's OAuth web client (Google Cloud console → APIs & Services →
   Credentials), and Apple needs the same handler on the staging Services ID.
4. **Build → Firestore → Create database**, production mode, location **nam5 (us-central)** to match
   production.
5. **Build → Storage → Get started**, same location.
6. **Project settings → General → Your apps → Web app** "RecipePrinter Staging". Copy the config
   (it's public) into `.env.staging.local` and send me the values.
7. **App Check**: register the web app with **reCAPTCHA Enterprise** (Firebase no longer accepts new
   classic v3 registrations, 2026-12). Staging sets `NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY`, and
   `lib/firebase/appCheck.ts` then uses `ReCaptchaEnterpriseProvider`; production keeps its existing
   v3 key in `NEXT_PUBLIC_RECAPTCHA_SITE_KEY`. Enterprise needs no secret pasted anywhere. Add a
   debug token for local use.
8. **Google Cloud console → Billing → Budgets & alerts → Create budget**: project
   `recipeprinter-staging`, $5 monthly, alerts at 50/90/100%, and under **Manage notifications**
   connect a new Pub/Sub topic `staging-budget`.

Then I deploy the rules and indexes (`scripts/deploy-backend-config.sh staging`) and the budget cap
(below), and test the cap with a fake notification.

Notes from doing it (2026-12-07):

- Staging has one Storage bucket, so `.firebaserc` maps both storage targets (`main`, `legacy`) to
  it. Production keeps two.
- The budget cap runs as `budget-cap@recipeprinter-staging.iam.gserviceaccount.com` with
  `roles/billing.projectManager` on the billing account (it holds `deleteBillingAssignment`),
  `roles/browser` on the project (to read the billing status), and `roles/run.invoker` +
  `roles/eventarc.eventReceiver` for the Pub/Sub trigger. Deploy it with
  `CLOUDSDK_CORE_PROJECT=recipeprinter-staging CLOUDSDK_BILLING_QUOTA_PROJECT=recipeprinter-staging`
  set, or gcloud may bill the call to whatever project is configured locally. `DRY_RUN=1` makes it
  log instead of acting; the live deploy has no `DRY_RUN`.

### 2. Secrets for the staging functions

In **Google Cloud console → Security → Secret Manager** (project `recipeprinter-staging`), create
each with a **new** value, never the production one:

| Secret | Value |
|---|---|
| `RECIPEPRINTER_PARSER_SECRET` | `openssl rand -hex 32` (also goes in Vercel Preview) |
| `RECIPEPRINTER_PDF_AUTH` | `openssl rand -hex 32` (also goes in Vercel Preview) |
| `RECIPEPRINTER_EMAIL_CODE_PEPPER` | `openssl rand -hex 32` |
| `RESEND_API_KEY` | A new Resend key named "staging", sending access only |
| `OPENAI_KEY` | A key from a new OpenAI project "RecipePrinter Staging" with a monthly hard limit (say $5) |
| `RECIPEPRINTER_REVENUECAT_API_KEY`, `RECIPEPRINTER_REVENUECAT_V2_KEY`, `RECIPEPRINTER_REVENUECAT_WEBHOOK_AUTH` | From the staging RevenueCat project (step 3); the webhook auth is `openssl rand -hex 32` |
| `RECIPEPRINTER_META_CAPI_TOKEN`, `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | `unused` (declared by the code, never used in staging) |

Keys a dashboard issues are pasted straight from the clipboard, so they never pass through a chat:
`pbpaste | tr -d '\n' | gcloud secrets create NAME --project recipeprinter-staging --data-file=-`.
Generated ones are created the same way from `openssl rand -hex 32`. To copy one into another
dashboard (Vercel, RevenueCat): `gcloud secrets versions access latest --secret NAME --project
recipeprinter-staging | pbcopy`.

A function reads the secret version that was latest **when it was deployed**. After adding a new
version, redeploy the functions that use it (`firebase deploy --project staging --only
functions:default:<name> --force` from CookPilot), or they keep the old value.

The Vercel **Protection Bypass for Automation** secret isn't a Secret Manager value; it's appended
to `functions-pdf/.env.recipeprinter-staging` (gitignored) as `VERCEL_PROTECTION_BYPASS=…`.

I write `functions/.env.recipeprinter-staging` and `functions-pdf/.env.recipeprinter-staging` in
CookPilot (`RECIPEPRINTER_ORIGIN=https://staging.recipeprinter.com`, sandbox purchases on, Meta
CAPI off, scraper key blank, the staging RevenueCat project id, your email allowlist), run
`scripts/deploy-staging.sh --check`, and deploy once you say so.

### 3. RevenueCat staging project

1. RevenueCat dashboard → **Create new project** "RecipePrinter Staging".
2. Add a **Web Billing** app and connect Stripe (the same Stripe account is fine; staging only ever
   uses the sandbox key, which charges nothing).
3. Recreate the products, entitlements and offerings with the **same identifiers** as production.
4. **Integrations → Webhooks**: URL = the staging `recipePrinterRevenueCatWebhook` (I'll send it after
   the deploy), Authorization = the staging `RECIPEPRINTER_REVENUECAT_WEBHOOK_AUTH`.
5. Send me the project id, the Web Billing **sandbox** key (`rcb_sb_…`) and a v2 secret key.
6. In the **production** project, nothing changes. Sandbox purchases will stop arriving there once
   local builds use the staging key.

### 4. Vercel

1. **Settings → Environment Variables**: for every variable that exists for Production, add a
   **Preview**-scoped value from staging (I'll give you the full list with values). Production values
   stay exactly as they are.
2. **Settings → Domains → Add** `staging.recipeprinter.com`, assigned to Git branch `staging`. Add the
   CNAME it shows at your DNS provider.
3. **Settings → Deployment Protection**: Vercel Authentication on for **Standard Protection**; create
   a **Protection Bypass for Automation** secret and send it to me (it goes in the staging renderer's
   settings).
4. Optional: a Vercel access token for `env-drift-check.mjs`, read-only use.

Until step 4 is done, previews keep pointing at production, so the guard ships only after it.

## Order of work

History. Every step below is done (staging has been live since PR 481, 2026-12-08), except switching the main
checkout's `.env.local`, the last row.

| Step | Who | Needs | Status |
|---|---|---|---|
| Guard, tests, local emulator dev, noindex, script gates, rules/indexes deploy, drift check | Me | Nothing | Built on `claude/environments` (unpushed) |
| CookPilot functions guard, tests, staging deploy script | Me | Nothing | Built on CookPilot `claude/environments` (unpushed) |
| 1. Firebase project + budget | Amelia | | Done 2026-12-07 (App Check v3 key still to make) |
| Rules, indexes, budget cap deployed to staging | Me | 1 | Done 2026-12-07; cap live, tested |
| Staging function settings written; `deploy-staging.sh --check` clean | Me | 1 | Done 2026-12-07 |
| 2. Staging secrets, 3. RevenueCat staging | Amelia | 1 | |
| Staging functions deployed; drift check clean | Me | 2, 3, your go-ahead | |
| 4. Vercel Preview variables, domain, protection | Amelia | Staging functions up | |
| `claude/environments` merged (guard live; previews now staging) | Amelia's go-ahead | 4 | |
| CookPilot branch merged and deployed to production | Amelia's go-ahead | Any time after; changes nothing in production except retiring the sandbox escape hatch | |
| Staging seed: test accounts, books at 12 / 175 / 400 recipes, legacy-shaped documents | Me | Staging up | |
| Your `.env.local` switched to staging values | Amelia or me | Merge | Open: Amelia's call (closeout checklist row 31) |

## Fit with the engineering roadmap

A separate initiative from the architecture work; nothing here touches the print page's state or
the architecture branches. Proposed row for `docs/engineering-roadmap.md`:

> **E-1 Environments** (docs/environments.md). Before the A-1 switch (release 4), A-5 and Studio.
> Releases 1 to 3 can go ahead as planned. Until previews point at staging, PR 476's manual
> checklist runs on a preview that writes **production** data: use a test account there, or wait.
> The A-1 switch, A-5's split-document migration and A-6's legacy cleanup each get a staging
> rehearsal on seeded data first. Studio's billing work is tested on staging's RevenueCat project.

## Open decisions

- CookPilot's `.firebaserc` still has `default: pageturner-951b4`, so a bare `firebase deploy` from
  CookPilot's root goes there. Removing the default would make it refuse; CookPilot's CLAUDE.md
  describes it as intentional, so it's yours to decide.
- Moving the production-only values in CookPilot's `functions/.env` to `functions/.env.cookpilot-bbecb`
  (same production result, nothing left to override in staging). The deploy check makes it optional.
