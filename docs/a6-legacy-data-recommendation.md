# A-6 legacy data: migrate or keep the compatibility paths?

Prepared 2026-12-09. Read-only work only: nothing has been migrated.

## Decision (Amelia, 2026-12-09)

**No migration. Keep every compatibility path**, including the browser recovery-key reader. In her
words: "I'd prefer to retain legacy data compatibility rather than migrate existing projects or
purchase records unnecessarily" and "Retain existing browser recovery support as well".

So none of the deletions below is scheduled. The analysis stays as the record of what each path
costs and protects, for whenever one of them is next touched.

## Counts (production, `npm run audit:legacy-data`)

Run read-only on 2026-12-09 by the codebase audit session, with Amelia's approval in that session.

| Category | Count |
|---|---|
| Saved projects (namespaced) | 108 |
| 1. Inline, pre-split | **3** (last updated 2026-08-05 to 2026-08-27), 0 of them cookbooks |
| Split across documents (A-5) | 0 |
| 2. `stashedCookbook` | **2** in split content (last updated 2026-09-13 to 2026-09-14), 0 in inline documents |
| 3. Old recovery keys | in browsers only, not countable |
| 4. Old profile `recipePrinterEntitlements` | 36 hold it, **2 only in the old profile** |
| 4. Old profile `recipePrinterRevenueCatSyncedAt` | 36 hold it, **2 only in the old profile** |
| 4. Old profile `recipePrinterFirstCookbookGrantedAt` | 13 hold it, **0 only in the old profile** |

## Recommendation in one line (adopted)

Keep every compatibility path for now. Each one is small and already tested. Each migration would
mean writing to customers' books or account documents, which is where a bug costs the most, in
exchange for deleting a few dozen lines that nobody has to touch. The recovery-key reader was the
one path with a possible deletion date; Amelia chose to keep that too.

## Per category

### 1. Saved projects written before the content split (inline documents)

- **Code a migration would let us delete:** `isInlineDocument` in `lib/printProjects.ts`, about 10
  lines, used in two places (the projects list summary and opening a book), and its twin in
  `scripts/legacyMigration.mjs`. Nothing else branches on it.
- **Customer benefit:** none they'd see. An inline book opens, prints and exports exactly like a split
  one, and it re-saves itself into the split form the next time the cook saves it.
- **Risk:** a production write to every remaining inline book, each holding a cook's whole recipe
  collection. `scripts/legacy-data-migrate.mjs` is careful (one transaction per project, re-reads
  first, skips anything that changed, skips anything over 1 MiB), but a wrong split loses recipes,
  and the reader it frees up costs nothing to keep.
- **Staging dry run:** `scripts/staging-seed.mts` seeds one inline cookbook
  (`seed-legacy-inline`, 12 recipes in 3 chapters). That proves the happy path. It doesn't cover the
  shapes real old books have and the seed doesn't: cards (not cookbooks), books with photos stored
  inline as base64 from before Storage, books near 1 MiB, empty books. A rehearsal would need copies
  of those shapes first.
- **Verdict:** keep the reader. The count is 3 card jobs, none a cookbook, untouched since August.
  Each becomes a split document the moment its cook saves it, and the reader is 10 lines. A
  migration for 3 documents costs more care than it saves.

### 2. `stashedCookbook` (a book set aside by the retired "Print as recipe cards instead")

- **Code a migration would let us delete:** 36 references across 9 files: `restoreCookbook` and the
  stash handling in `lib/project.ts`, the stash's copy through save, split and parts
  (`lib/printProjects.ts`, `lib/projectContentParts.ts`, `lib/localProjects.ts`), its size count
  (`lib/projectSize.ts`), photo upload walking it (`lib/photoStorage.ts`), the PDF export stripping
  it (`lib/cookbookPdfExport.ts`), and opening and exporting (`app/print/...`). This is the only
  category where the deletion is big enough to matter.
- **Customer benefit:** a cook with a stash gets their set-aside book back only through
  `restoreCookbook`. If the count is above zero, deleting the field would throw away a book they
  can still restore today. There's no visible benefit to them from migrating.
- **Risk of migrating:** "migrating" a stash means choosing for the cook: either restore it as its
  own project (a new book appears in their list unasked) or drop it (data loss). Both are writes
  to customer data, and the first adds a project they didn't make.
- **Staging dry run:** the seed has one card job holding a stash (`seed-stashed-cookbook`). It
  covers the read path, not a migration, because there's no migration script for stashes yet.
- **Verdict:** the count is 2 (both last saved 2026-09-13/14, the day after the stash's last
  feature change). Two cooks can still restore a set-aside book through `restoreCookbook`, so keep
  the code. Our mistakes aren't the cook's chore, so no "restore your old book" prompt either. If
  the code ever has to go, the gentle route is restoring each of the two stashes as its own project
  (two documents, staging-rehearsed on `seed-stashed-cookbook`, with Amelia's go-ahead), not
  dropping them.

### 3. Old recovery keys in browsers (`LEGACY_KEYS` in `lib/workingDraft.ts`)

- **Code it would let us delete:** `legacySnapshot` and `LEGACY_KEYS`, about 25 lines.
- **Count:** not countable. The keys live in each browser's localStorage. They were last written by
  builds before 2026-11-19 (commit 00d197e8), and a page that reads them migrates and removes them.
- **Customer benefit of keeping it:** a cook who left an unsaved draft in a browser before
  2026-11-19 and hasn't opened RecipePrinter in that browser since still gets it back.
- **Risk of deleting:** that draft is lost silently. Nothing server-side is touched.
- **Staging dry run:** doesn't apply (no server data). The existing `lib/workingDraft` tests cover
  the reader.
- **Verdict:** keep it. (This write-up first suggested deleting it around 2027-05-19, six months
  after the last write; Amelia decided to retain browser recovery support, so there's no date.)

### 4. Pre-namespace account profiles (`users/{uid}`)

- **Code a migration would let us delete:** the second read in `lib/recipePrinterUserProfile.ts`
  and in `lib/server/printPass.ts` (`activeEntitlements`). That's one extra document read on each
  access check, a few lines each.
- **Customer benefit of keeping it:** the count shows how many accounts would lose an entitlement or
  their first-cookbook grant if the read went away. Any non-zero count means real customers.
- **Risk of migrating:** copying fields into the namespaced profile writes to the account documents
  that decide what a customer owns, in a project CookPilot shares. A mistake there removes something
  a customer paid for, which is the worst failure in this list.
- **Staging dry run:** the seed doesn't create old-location profiles, so a rehearsal would need one
  added.
- **Verdict:** keep the read, at least until the pricing work has decided how entitlements are
  stored. One extra small read per access check isn't worth putting purchases at risk.

#### The 2 accounts whose entitlements are only in the old profile

For 2 accounts, `recipePrinterEntitlements` (and `recipePrinterRevenueCatSyncedAt`) exist only in
`users/{uid}`, with nothing in the namespaced profile. The audit counts that the field is there, not
whether anything in it is active, so these may be live Pro subscriptions, lifetime theme purchases
(the four legacy templates), or expired entries.

**What the fallback read does for them today:** both readers merge the two profiles, namespaced over
old (`{ ...legacy, ...namespaced }`), so the old mirror is the *only* mirror these accounts have. It
is what decides, for them:

- the server-gated exports (`app/api/cookbook-pdf`, `app/api/card-export`) and the signed print
  pass that carries Pro into Safari (`app/api/print-pass`), all through `activeEntitlements` in
  `lib/server/printPass.ts`;
- the client's fallback when RevenueCat can't be reached (`lib/proAccessFallback.ts`, via
  `lib/recipePrinterUserProfile.ts`).

**If that read is deleted before the pricing work:** the server would see no entitlement for them.
Whatever they own would stop working everywhere the mirror decides it: exports gated as if they were
free, no print pass in Safari, and no fallback when RevenueCat is slow, while the app (asking
RevenueCat directly) might still say they own it. That's a paying customer losing what they paid
for, with a confusing half-working state on top. A renewing subscription would heal on its next
webhook event if the webhook now writes the namespaced profile, but a lifetime theme purchase never
renews, so nothing would ever rewrite it.

**What to do before ever deleting it:** look the two accounts up read-only in RevenueCat (Amelia's
call) to see what they own; if anything is active, the pricing work should carry their entitlement
into wherever it stores entitlements (a CookPilot webhook resync for those two customers, not a
hand-written Firestore edit). Only after both show up in the namespaced profile, and the
"only in the old profile" count reads 0, can the read go, as a plain deletion with no data change.

## What would change this

- Category 1 or 4 counts in the low single digits *and* a reason to touch that code anyway.
- A storage or read-cost problem traced to these paths (none known: the profile read is one tiny
  document, and inline books are rare and shrink as cooks save them).
