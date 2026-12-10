# Photo previews

Miniatures (the rail, the phone Pages strip) draw a small copy of an uploaded photo, its preview,
instead of the full photo. The deck, print and PDFs always use the original. Code:
`lib/photoPreview.ts`, written at upload by `lib/photoStorage.ts`.

## Who can read a preview

The same people who can read its photo, and nobody else.

- Production Storage enforces App Check. A plain `<img>` request can't carry an App Check token, so a
  Storage link without a download token is refused (401). Until 2026-12-09 preview links had no
  token, so every preview failed in production and the miniature fell back to the original one
  request later. Staging didn't enforce App Check, so it never showed.
- A preview is now always asked for with a download token, and only one that is already kept
  beside its original:
  - **Uploaded since this fix:** the preview's own token, recorded at upload in the original's saved
    link as `previewToken`. A client can't give an object a token of its choosing.
  - **Uploaded earlier, or backfilled:** the original's own token. `scripts/photo-storage-backfill.mjs`
    adds it to the preview, so the preview opens with exactly the link that already opens the photo.
- A preview's path is built from its original's path, so a link can only name its own photo's
  preview. Rules, buckets and App Check are unchanged.
- Deleting a photo deletes its preview (`photoObjectsToDelete`), including an older photo's backfilled
  preview whether or not this build draws it. Deleting an account removes the whole
  `photos/users/{uid}/` folder.

Checked in production, read-only, on 2026-12-09 against one preview: no token 401, a wrong token
401, its own token 200.

Test: `lib/photoPreview.test.ts`, "carry a download token that grants the preview, never one of their
own making, and go with their original". `lib/photoPreviewFallback.test.ts` holds the fallback to the
original when a preview fails.

## Known limit: revoking a token by hand

Nothing in the app revokes download tokens. If someone ever revokes a photo's token by hand (Firebase
console, Storage, "Revoke" on the file), only that object changes:

- **A preview with its own token** (uploaded since this fix) keeps opening with it. To cut off access
  to a photo, revoke the preview's token too, or delete both files.
- **A backfilled preview** carries a copy of the original's token in its own metadata. Revoking the
  original's token doesn't remove that copy. Revoke it on the preview as well.

In practice: to make a photo unreachable, delete it (the app deletes the preview with it), rather
than revoking tokens.

## Rolling back

New links are safe on older deployments:

- The extra `previewToken` field in a saved photo link is ignored by Storage. In production, read-only
  on 2026-12-09, an original opened the same (200, same bytes) with and without it.
- An older build asks for the preview without a token, gets 401 and falls back to the original, which
  is what every production miniature did before this fix.
- Older delete code finds the file by its path and ignores the query, so photos and previews still
  delete.
