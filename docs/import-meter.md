# Import meter runbook

How to deploy, switch on, watch and roll back the free import meter. The design and the reasons
are in [import-meter-plan.md](import-meter-plan.md). This file is the procedure.

**Where things stand (2026-10-10):** the meter and its client wiring are live and switched off.
There is no measurement phase (plan rev 5): the limit is decided at 10 per fixed 30 days (they start with the first import), and
the next step is the enforcement build and go-live (plan section 9, step D). Until then, do not
create the config doc: counting starts at go-live so everyone begins with a full 10.

---

## 1. What exists where

| Piece | Repo | State |
|---|---|---|
| `recipe_imported` fields (`importId`, `extra`, `cookbook`, `bookRecipes`, `bookBought`) | RecipePrinter | built (step A) |
| Client wiring: `lib/importMeter.ts`, `lib/freeImports.ts`, `runParse` reserve → parse → settle | RecipePrinter | built (step C), inert |
| `x-rp-import-id` header, forwarded by `/api/parse` as `importId` | RecipePrinter | built (step C) |
| Privacy policy: "Import counts" and its retention line | RecipePrinter | drafted, needs Amelia's approval (B4) |
| `recipePrinterImportMeter` callable, `hasImportId` log line | CookPilot | deployed 2026-10-10 (`5443f1d`, `58cbad2`) and checked; `mode` is off |
| `recipePrinterConfig/importMeter` doc, TTL policy on `recipePrinterImportMeter` | CookPilot / GCP | Amelia's to create (B2) |
| Network check (`recipePrinterMeterNet`, `RECIPEPRINTER_METER_NET_KEY`) | CookPilot | **dropped 2026-10-10**; no IP addresses are processed for the meter |

Nothing reaches production until RecipePrinter is pushed, and pushing is Amelia's call.

---

## 2. The switches

Three switches. All three start off, and each one is safe to flip back on its own.

| Switch | Where | Values | What it does |
|---|---|---|---|
| `IMPORT_METER_DEPLOYED` | `lib/importMeter.ts` (RecipePrinter, needs a deploy) | `true`, live since 2026-10-10 (PR #185); `false` to roll back | `false`: the client never calls the meter, so imports behave exactly as before step C. `true`: free card-mode imports reserve and settle. |
| `mode` | Firestore `recipePrinterConfig/importMeter` (CookPilot, no deploy, read through a 60 s cache) | `"off"`, `"measure"` (`"enforce"` comes with go-live) | `off`: every call answers `{ mode: "off", allowed: true }` and touches no documents. `measure`: records imports, refuses nobody. |
| `IMPORT_ALLOWANCE_LIVE` | `lib/freeImports.ts` (RecipePrinter) | `false` | Gates enforcement and all allowance copy. Only the go-live PR sets it. Even with `mode: "enforce"`, a build where this is `false` can't refuse anyone. |

**Rules:**
- `IMPORT_METER_DEPLOYED` stays `false` until section 4's checks pass against the production
  callable. Calling a function that doesn't exist would cost every free import a failed request.
- `mode` never goes to `measure` before the privacy sentence is live in production.
- A meter error, a missing function, or a reserve slower than 5 seconds records
  `import_meter_unavailable` and **stops the import** with a card to try again (since 2026-12-11;
  it used to import normally). See 5d.

---

## 3. Deployment sequence

Each step needs the one before it. Steps marked **(Amelia)** need her credentials or her go-ahead.

1. **Approve the privacy wording (B4, Amelia).** The draft is in `app/privacy/page.tsx`
   ("Import counts" in section 4 and its line in section 11).
2. **Go-ahead for the CookPilot deploy (B1, Amelia).** It's the shared production backend.
3. **Check CookPilot's working tree matches production (B3).** CookPilot deploys from its working
   tree, so an older tree rolls live changes back:
   ```bash
   cd /Users/ameliawinger/Desktop/CookPilot && git status --short && firebase functions:list --project cookpilot-bbecb --json
   ```
   Compare each function's `source.storageSource.generation` with the files' mtimes and the last
   commit. Stop if the tree is behind.
4. **No secret to create.** The network check (plan section 7) was dropped on 2026-10-10, so
   the meter needs no secret of its own. The deploy still needs the existing `OPENAI_KEY` and
   `RECIPEPRINTER_PARSER_SECRET`, which are already set.
5. **Create the config doc, off (Amelia, Firebase console).** Collection `recipePrinterConfig`,
   document `importMeter`:
   ```json
   { "mode": "off", "windowDays": 30, "pendingTtlSeconds": 300, "candidateLimits": [5, 10] }
   ```
   A missing doc must also read as `off` in the callable, so this order is a belt-and-braces
   step, not a dependency.
6. **Turn on TTL for the meter collection (B2, Amelia).** Takes effect within about a day;
   deletes are best-effort, usually within 24 hours of `expiresAt`. `gcloud` isn't installed on
   this Mac, so use the console: Google Cloud console → project `cookpilot-bbecb` → Firestore →
   **Time-to-live (TTL)** → **Create policy**, collection group `recipePrinterImportMeter`,
   timestamp field `expiresAt`. The console only offers collections that exist, so create a
   `placeholder` document with a timestamp field `expiresAt` first if the name doesn't come up.
7. **Deploy step B (after B1 and steps 3 to 6).** From the CookPilot main tree (never a
   worktree). Build first: the CLI finds functions in the compiled `lib/`, and this codebase's
   predeploy runs `npm test` but not the build, so without it the new function isn't deployed.
   ```bash
   cd /Users/ameliawinger/Desktop/CookPilot/functions && npm run build && firebase deploy --only functions:recipePrinterImportMeter,functions:recipePrinterParseRecipeFromURL --project cookpilot-bbecb
   ```
   The meter doesn't read or write CookPilot's hourly parse quotas. Those stay exactly as they
   are.
8. **Verify the production callable (section 4).** Still `mode: "off"`.
9. **Flip `IMPORT_METER_DEPLOYED` to `true`** in a one-line RecipePrinter commit. Run
   `npm run verify`. Push only when Amelia says so (push = production deploy). With `mode: "off"`
   this costs one function call per free import and records nothing.
10. **Confirm the privacy sentence is live** on recipeprinter.com/privacy. Read the deployed
    source or use `curl`; never open production in a browser (it would land in PostHog).
11. **Steps 1 to 10 are done (2026-10-10).** Do not set `mode: "measure"`. The next switch-on
    is `mode: "enforce"`, on go-live day, after the enforcing build and its copy are live.

---

## 4. Verifying the production callable (before `IMPORT_METER_DEPLOYED = true`)

Never from production in a browser (it would land in PostHog), and never with a recipe import
(those bill ScraperAPI and OpenAI through CookPilot). The checks call the meter directly, with
the same App Check debug-token exchange the production monitor uses (`checks/signin.mjs` in
`recipeprinter-monitor`). They run with Amelia's debug token, so she runs them or sets the env.

1. **It's listed:**
   ```bash
   firebase functions:list --project cookpilot-bbecb | grep recipePrinterImportMeter
   ```
2. **It answers, with App Check.** One command, which reads the web config and the local-dev
   App Check debug token from `.env.local` and prints only the meter's answers:
   ```bash
   node scripts/check-import-meter.mjs
   ```
   Expect `PASS`, with `mode: "off"` until the config doc says `measure`. A cold start can take a
   few seconds. It reserves and then settles one made-up import as a failure, so nothing is ever
   counted.
3. **It wrote nothing.** In the Firebase console, `recipePrinterImportMeter` has no document for
   this check.
4. **Without App Check it's refused.** The same `curl` without the `x-firebase-appcheck` header
   answers 401, not a result.
5. **Fail-open still holds:** `lib/importMeter.test.ts` passes (`npm run verify`).

Only when all five pass does `IMPORT_METER_DEPLOYED` become `true`.

---

## 5. Day-one checks (removed)

There is no measurement phase, so there is nothing to watch before go-live. The go-live checks
will be written with the enforcement build.

---

## 5b. Go-live: switching the limit on

Built on branch `claude/import-allowance` (RecipePrinter) and commit `9e88c89` (CookPilot). The
order matters: each step is safe to stop after.

1. **Deploy the CookPilot meter (Amelia).** It adds `enforce`, the `status` op and usage in every
   answer. The live RecipePrinter build ignores the new fields, and with no config doc the meter
   stays off, so this changes nothing for anyone:
   ```bash
   cd /Users/ameliawinger/Desktop/CookPilot/functions && npm run build && firebase deploy --only functions:recipePrinterImportMeter --project cookpilot-bbecb
   ```
2. **Check it:** `node scripts/check-import-meter.mjs` from the RecipePrinter repo. Expect `PASS`
   with `mode "off"`.
3. **Amelia approves the wording** (the usage line, the limit dialog, the cookbook preview lines,
   and the changed FAQ, pricing and llms.txt sentences).
4. **Merge the RecipePrinter PR.** The copy and the usage line go live. Nothing is refused yet,
   because the server is still off; the import boxes show "10 free recipe imports every 30 days".
   The cookbook preview cap of 10 IS live from this moment: it is checked in the browser.
5. **Switch the limit on (Amelia, Firebase console).** Create `recipePrinterConfig/importMeter`
   with a string field `mode` set to `enforce`. Optional number field `limit` (default 10, at most
   30). Counting starts now, so everyone begins with a full 10.
6. **Check:** run the script again. Expect `mode "enforce"` and `used: 0, limit: 10`.

**To stop:** set `mode` to `off` (within 60 seconds nobody is refused and nothing is counted). To
also remove the copy and the cookbook cap, set `IMPORT_ALLOWANCE_LIVE = false` and ship that.

---

## 5c. Added after the first build (2026-10-10)

- **A fixed 30 days, ending at midnight.** The 30 days start with the first import, and all 10
  come back together at 12:00 AM starting the day they end, in the cook's own time zone (the site
  sends it as `tz`). "Resets Nov 9" means from the first minute of Nov 9.
- **A repeat gets through, even at the limit** (Amelia, 2026-10-12; was refused until then). The
  same link or text again within the 30 days uses nothing, so being out of imports doesn't stop it.
  The meter has to check the dedupe key BEFORE the limit (CookPilot). RecipePrinter's own checks
  (the homepage and SEO pages before `/print`, and rule E1) recognise repeats from the keys this
  browser had counted (`recipeprinter:import-counted:v1`).
- **A manual hold.** To keep one browser or account at "none left" until a date, add a timestamp
  field `holdUntil` to its document in `recipePrinterImportMeter` (`b_…` for a browser, `u_<uid>`
  for an account). It ends at midnight starting that date. Remove the field to lift it. A hold on
  a signed-out browser is that browser only.
- **Only the real site is counted.** localhost, LAN addresses and Vercel previews skip the meter.
  To test the limit locally, run the dev server with `NEXT_PUBLIC_FIREBASE_LOCAL_FUNCTIONS=1` and
  a local stand-in for the callables on port 3211.
- **Pro is never limited**, and the site forgets the free count the moment it knows someone is
  Pro. The backend recognises Pro from its own record of RevenueCat; keep
  `RECIPEPRINTER_ACCEPT_SANDBOX_EVENTS` off in production so a test purchase can't write to it.
- **Photo imports per hour** are 10 free and 50 Pro (were 5 and 30), so a free cook can spend all
  10 imports on photos. Neither number is listed as a plan benefit any more.
- **Don't clear `recipePrinterImportMeter` at go-live** if any document carries a `holdUntil`.

---

## 5d. Server-side enforcement: import tickets (2026-12-11)

Until now the parsers never checked that an import had been reserved, and an unreachable meter let
the import through. Both are closed in two halves.

**Already in this repo (ships with the branch):**
- A meter that can't be reached no longer fails open without limit (2026-12-11, from 30 days of
  `import_meter_unavailable`: 15 people, every one a real customer who went on to import):
  - A reserve waits up to 20 s (`IMPORT_METER_RESERVE_PATIENCE_MS`), which catches the cold
    starts (5-6 s) and most slow App Check tokens (8-19 s on Windows Chrome/Edge).
  - Still out of reach: if the last answer said they were out, the limit dialog. A link or text
    this browser already imported in the 30 days goes ahead (it counts for nothing). Otherwise up
    to `METER_GRACE_PER_DAY` (3) imports a day go ahead on grace (`meterGrace`, event
    `import_meter_grace`), raise the remembered count, and are put on record (reserve + settle)
    the next time the meter answers. Past that, a card with Try again (`meter_unavailable`).
  - Pro, Studio and bought books are never metered, so none of this touches a paying customer.
  - **With `requireTicket` on, a grace import has no ticket and the parser refuses it.** Before
    switching tickets on, decide whether grace stays (the parser would have to accept a few
    ticketless imports per browser) or goes.
- Every parse call carries its import id: `/api/parse` (URL and supplied-HTML parsers), and the
  `parseRecipeFromURL`, `parseRecipeFromImages` and `parseSocialRecipe` callables.
- `METER_TICKETS` in `lib/importMeter.ts`, **false**. When true, every import reserves (a Pro
  member's and a bought book's too, the book sending its id), so each has a ticket.

**In CookPilot, commit `261a571`, not deployed:** reserve writes `recipePrinterImportTickets/{importId}`
for every allowed import (counted, duplicate, pro, bought book checked against
`cookbookUnlocks/{bookId}`); the parsers refuse a RecipePrinter call without a live ticket
(callables: `failed-precondition`, `no_import_ticket`; HTTP parsers: 409); a success settled after
its pending entry went stale still counts, once. Two config switches on
`recipePrinterConfig/importMeter`, both off: `issueTickets`, `requireTicket` (enforce mode only).

**Switch-on order (each step Amelia's call):**
1. Deploy CookPilot `261a571` (shared production backend). Nothing changes while both switches are off.
2. Set `METER_TICKETS = true`, verify, ship RecipePrinter.
3. Set `issueTickets: true`. Wait at least 15 minutes (ticket life) and check imports still land.
4. Set `requireTicket: true`.
5. Optional: TTL policy on `recipePrinterImportTickets`, field `expiresAt`.
6. The production monitor's import check must reserve first, or it will be refused from step 4.

**Known gap:** a callable call with no `rpAnonId` isn't checked (it looks like a CookPilot app
call). It then falls under CookPilot's own hourly limits, not the 30-day allowance.

---

## 6. Rollback

Fastest first. None of them touches Pro, cookbook purchases or the hourly parse quotas.

1. **Stop measuring, instantly:** set `mode: "off"` in `recipePrinterConfig/importMeter`.
   Within 60 seconds every call returns without reading or writing documents. No deploy.
2. **Stop the client calling at all:** set `IMPORT_METER_DEPLOYED = false`, `npm run verify`,
   and push (Amelia's call). Imports go back to exactly their pre-meter behaviour.
3. **Automatic, always on:** any meter error or a reserve slower than 5 seconds stops that import
   with a card to try again (5d). To let imports through while the meter is down, set
   `IMPORT_METER_DEPLOYED = false` (step 2).
4. **Code:** revert the RecipePrinter commits. The CookPilot function can stay deployed and idle.
5. **Remove the function** only after the client no longer calls it (step 2 live):
   ```bash
   firebase functions:delete recipePrinterImportMeter --project cookpilot-bbecb
   ```
6. **Data:** TTL deletes meter documents 31 days after a subject's last import. Nothing else needs cleaning up. Deleting them sooner is Amelia's
   call, from the console.

If the meter stays off for more than a few days, keep the privacy sentence anyway. It describes
something we may do, and removing and re-adding it is churn.

---

## 7. What this rollout must not change

- **Pro:** the client only reads `hasProEntitlement` to skip the meter. No entitlement is
  written, and every Pro gate (`computeProLocks`, `singleRecipeOnly`) is unchanged.
- **Cookbooks:** cookbook imports never call the meter, including the homepage replay into a
  new book (`meterExempt`). Their only change is extra `recipe_imported` fields.
- **Hourly quotas:** 5 photos an hour (30 for Pro) and 30 links an hour per visitor live in
  CookPilot's parser callables and are untouched. The meter is a separate function and must not
  count toward them. The `/api/parse` IP limit is untouched.
- **Marketing copy:** no allowance wording anywhere until the go-live PR.
