# A-6 legacy data: migrate or keep the compatibility paths?

Prepared 2026-12-09. Read-only work only: nothing has been migrated.

## Counts (production, `npm run audit:legacy-data`)

COUNTS_PENDING: the read-only run against `cookpilot-bbecb` is waiting on Amelia's go-ahead in chat.

## Recommendation in one line

Keep every compatibility path for now. Each one is small and already tested. Each migration would
mean writing to customers' books or account documents, which is where a bug costs the most, in
exchange for deleting a few dozen lines that nobody has to touch. The only path worth a dated plan
is the old recovery-key reader, and that's a deletion with no data to move.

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
- **Verdict:** keep the reader. Revisit only if the count is a handful of books, all untouched for
  months, and the split code is changing anyway.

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
- **Verdict:** if the count is 0, delete the code in an ordinary release (no data change; keep the
  type optional for a release in case a device shelf still holds one). If it's above 0, keep it.
  Our mistakes aren't the cook's chore, so no "restore your old book" prompt either.

### 3. Old recovery keys in browsers (`LEGACY_KEYS` in `lib/workingDraft.ts`)

- **Code it would let us delete:** `legacySnapshot` and `LEGACY_KEYS`, about 25 lines.
- **Count:** not countable. The keys live in each browser's localStorage. They were last written by
  builds before 2026-11-19 (commit 00d197e8), and a page that reads them migrates and removes them.
- **Customer benefit of keeping it:** a cook who left an unsaved draft in a browser before
  2026-11-19 and hasn't opened RecipePrinter in that browser since still gets it back.
- **Risk of deleting:** that draft is lost silently. Nothing server-side is touched.
- **Staging dry run:** doesn't apply (no server data). The existing `lib/workingDraft` tests cover
  the reader.
- **Verdict:** keep it until about 2027-05-19 (six months after the last write), then delete it in
  an ordinary release. No migration exists or is needed.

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
- **Verdict:** keep the read. One extra small read per access check isn't worth putting purchases at
  risk. If the "only in the old profile" counts are all 0, the read can be deleted with no data
  change (a deletion, not a migration).

## What would change this

- Category 1 or 4 counts in the low single digits *and* a reason to touch that code anyway.
- A storage or read-cost problem traced to these paths (none known: the profile read is one tiny
  document, and inline books are rare and shrink as cooks save them).
