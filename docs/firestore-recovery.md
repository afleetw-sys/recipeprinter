# Recovering Firestore data

How to get back documents that were deleted or overwritten in production, what the protection
covers, and what it doesn't. Set up 2026-12-10 with Amelia's approval (closeout review, B3).

## What is protected

Production database: `cookpilot-bbecb`, database `(default)`, location `nam5`. It's shared with
CookPilot, so CookPilot's data is protected by the same settings.

| Protection | Setting | What it gives |
|---|---|---|
| Point-in-time recovery (PITR) | On, 7 days | Any document as it was at any whole minute in the last 7 days (any microsecond in the last hour). The earliest recoverable time started at 2026-12-10 01:12 UTC, one hour before PITR was turned on |
| Daily backup | Schedule `e8a78c24-f858-43c2-8421-62e7ecb55d6d`, kept 14 days | A full copy of the database once a day, kept for 14 days. The first one is taken within 24 hours of 2026-12-10 02:11 UTC |
| Delete protection | On | The database itself can't be deleted until someone turns this off first |

Check them any time (read only):

```bash
gcloud firestore databases describe --database='(default)' --project=cookpilot-bbecb --format="yaml(pointInTimeRecoveryEnablement,deleteProtectionState,versionRetentionPeriod,earliestVersionTime)"
gcloud firestore backups schedules list --database='(default)' --project=cookpilot-bbecb
gcloud firestore backups list --project=cookpilot-bbecb --format="table(name.basename(),database,snapshotTime,state)"
```

## What is NOT protected

- **Photos and other files in Cloud Storage** (`cookpilot-bbecb.firebasestorage.app`). Firestore
  backups don't include them. A deleted file is kept for 7 days by Storage's soft delete and can be
  restored in that window (`gcloud storage restore`). After that it's gone. Note that a restored book
  whose photos were deleted more than 7 days earlier will show missing photos.
- **Sign-in accounts** (Firebase Authentication). A deleted user can't be brought back by these
  backups, and their Firestore data would come back without a working sign-in.
- **Purchases.** RevenueCat is the record of truth; the Firestore entitlement mirror can be rebuilt
  from it by the webhook. Unlocks in Firestore are covered by the backups.
- **Anything only on a customer's device**: unsaved edits in the tab, and the device backup in the
  browser's storage.
- **Rules, indexes and functions**: these live in git, not in the database. Redeploy from the
  repositories.
- **Staging** (`recipeprinter-staging`) has no PITR or backups on `(default)`; it holds seeded test data only.
- **Older than the windows:** a deletion noticed after 7 days can only come from a daily backup (14
  days). After 14 days nothing is left.

## Cost

From Google's billing catalog (Firestore, North America 5), 2026-12-10:

| Item | Price | At today's size (0.039 GiB) |
|---|---|---|
| PITR storage | $0.18 per GiB-month of database size | about $0.01 a month |
| Backup storage | $0.03 per GiB-month, per backup kept | 14 backups: about $0.02 a month |
| Restore from a backup, or a PITR clone | $0.40 per GiB, each time | about $0.02 per restore |
| Delete protection | no charge listed | $0 |

So about 3 cents a month today. It grows with the database: at 1 GiB, about $0.60 a month
(PITR $0.18 plus 14 backups at $0.03).

## How to recover

Recovery never writes over the live database directly. It reads the old state, or makes a separate
copy of it, and then only the documents that need it are written back.

### A few documents (most cases: a book deleted or overwritten in the last 7 days)

1. Find when it went wrong. A save's time is on the project document (`updatedAt`), and support can
   see the cook's `project_saved` / `project_deleted` events in PostHog. Pick a whole minute
   **before** the damage, in UTC.
2. Read the documents as they were then. A book is
   `products/recipePrinter/users/<uid>/printProjects/<projectId>` plus its `content/main` (or
   `content/part-N` for a split book). The Firestore REST API reads any document at a past time with
   `?readTime=<RFC3339 timestamp>`:
   ```bash
   T=$(gcloud auth print-access-token)
   curl -s -H "Authorization: Bearer $T" "https://firestore.googleapis.com/v1/projects/cookpilot-bbecb/databases/(default)/documents/products/recipePrinter/users/<uid>/printProjects/<projectId>?readTime=2026-12-10T14:05:00Z"
   ```
3. Save the result to a file and check it's the version the cook wants (title, recipe count).
4. Write it back with the admin key or a REST `PATCH`. Bump `revision` past the current one, so an
   open tab sees a newer version rather than silently overwriting it. Tell the cook to reload.
5. Note in this file what was restored and why.

Writing to production needs Amelia's go-ahead every time.

### Many documents, or anything you'd rather inspect first: clone

Make a copy of the whole database at a past minute, into a **new** database in the same project,
then read from that copy:

```bash
gcloud firestore databases clone \
  --source-database=projects/cookpilot-bbecb/databases/'(default)' \
  --snapshot-time=2026-12-10T14:05:00Z \
  --destination-database=recovery-YYYYMMDD
```

The operation shows `done` before the copy is fully readable (see the drill below): wait until every document you need reads back. The
copy holds real customer data: keep it in the production project, never copy it to staging, read
what you need, and delete it as soon as you're done (`gcloud firestore databases delete
--database=recovery-YYYYMMDD`). It costs $0.40 per GiB to make.

### Older than 7 days: restore a daily backup

```bash
gcloud firestore backups list --project=cookpilot-bbecb
gcloud firestore databases restore \
  --source-backup=projects/cookpilot-bbecb/locations/nam5/backups/<backup-id> \
  --destination-database=recovery-YYYYMMDD --project=cookpilot-bbecb
```

A backup restores only into a new database, never over the live one. Then read and write back as
above, and delete the recovery database.

### If the whole database were lost

Delete protection makes this hard to do by accident. If it happened anyway, restore the latest
backup (or clone from PITR) into a new database, then point the apps at it. That means a change to
the Firebase config of both RecipePrinter and CookPilot, so the restored database would take
`(default)`'s place only after the empty one is removed. It's an outage-level event: Amelia decides,
step by step.

## Recovery drill, 2026-12-10 (synthetic data, staging project)

To prove the procedure without touching customer data, the drill ran in a separate database
(`restore-drill`) inside the staging project, holding only made-up books. Staging's normal
`(default)` database wasn't touched.

1. Created `restore-drill` (nam5, PITR on) and wrote two synthetic books in the app's shape:
   `book-1` ("Synthetic Lemon Cake") and `book-2` ("Synthetic Tomato Soup"), each with
   `content/main`.
2. Snapshot time: **2026-12-10 02:13:00 UTC**.
3. At 02:13:05 the "disaster": deleted `book-1` and its content, and emptied `book-2`'s recipes.
   Reading back confirmed `book-1` gone (404) and `book-2` with no recipes.
4. Cloned `restore-drill` at 02:13:00 into `restore-drill-restored`.
5. Result: both books came back whole in `restore-drill-restored`: `book-1` with "Synthetic
   Lemon Cake", `book-2` with "Synthetic Tomato Soup". The clone started at 02:13:25 and was fully
   readable at 02:22:33, about 9 minutes for a database of a few documents.
6. The few-documents path too: read `book-1` and both `content/main` documents from the live
   `restore-drill` at `readTime=2026-12-10T02:13:00Z`, wrote them back with `revision` bumped by
   one, and both books read back whole in the live database.

**Learned in the drill:** the clone operation reports `done` before the new database is fully
restored. For a minute or two reads fail with "undergoing a restore", then some documents answer
while others are still missing. Don't trust a clone until every document you need reads back, and
compare counts before writing anything back.

## Backup-restore drill, 2026-12-14 (synthetic data, staging project)

The daily-backup path, on the same synthetic `restore-drill` database. Staging project only.

1. Before: the live `restore-drill` read back whole (`book-1` "Synthetic Lemon Cake", `book-2`
   "Synthetic Tomato Soup"). Five daily backups existed (12-10 to 12-14, about 18:00 UTC each).
2. Restored the newest, `bced4bc5-19aa-4c62-912d-6ae3fd713f88` (snapshot 2026-12-14 18:38:13 UTC),
   into a new database:
   ```bash
   gcloud firestore databases restore \
     --source-backup=projects/recipeprinter-staging/locations/nam5/backups/bced4bc5-19aa-4c62-912d-6ae3fd713f88 \
     --destination-database=restore-drill-from-backup --project=recipeprinter-staging
   ```
   The command returns at once with the operation `PROCESSING` (no `--async` flag exists or is needed).
   Follow it with `gcloud firestore operations list --database=restore-drill-from-backup`.
3. Timings: started 21:41:46 UTC; operation `SUCCESSFUL` at 21:49:55 (8 minutes); until then every read
   failed. At 21:50:26 both books' `content/main` read back while their parent documents still
   answered 400; by 21:50:35 every document read back. **About 9 minutes in all**, as for the clone.
4. Result: both books whole in the restored database, the parents at `revision` 4, the state the
   12-10 write-back left, so the backup held the database as of its snapshot.
5. Deleted `restore-drill-from-backup` and `restore-drill` (and `restore-drill-restored` was already
   gone). The five backups of `restore-drill` expire on their own within 7 days.

**Learned:** the same as the clone, and sharper: a restore reports `SUCCESSFUL` before it is readable,
and child documents can answer before their parents. Check every document you need, parents
included, before trusting a restored database.

Not done here: listing production's backups (the drill stayed out of `cookpilot-bbecb`). The
read-only commands under "What is protected" show them.
