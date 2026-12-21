import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  serverTimestamp,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { afterAll, beforeAll, describe, test } from "vitest";

let environment: RulesTestEnvironment;

beforeAll(async () => {
  environment = await initializeTestEnvironment({
    projectId: "recipeprinter-rules-test",
    firestore: {
      rules: readFileSync(resolve("firestore.rules"), "utf8"),
      host: "127.0.0.1",
      port: 8088,
    },
    storage: {
      rules: readFileSync(resolve("storage.rules"), "utf8"),
      host: "127.0.0.1",
      port: 9198,
    },
  });
});

afterAll(async () => {
  await environment.cleanup();
});

describe("Recipe Printer Firestore namespace", () => {
  test("owners can create revisioned projects and other users cannot read them", async () => {
    const owner = environment.authenticatedContext("owner").firestore();
    const stranger = environment.authenticatedContext("stranger").firestore();
    const path = "products/recipePrinter/users/owner/printProjects/book-1";
    await assertSucceeds(
      setDoc(doc(owner, path), {
        id: "book-1",
        ownerUid: "owner",
        revision: 1,
        kind: "cookbook",
        sections: [],
        settings: {},
        createdAt: 1,
        updatedAt: 1,
      }),
    );
    await assertFails(getDoc(doc(stranger, path)));
  });

  test("owners can bootstrap harmless account metadata and refresh lastSeenAt", async () => {
    const owner = environment.authenticatedContext("account-owner").firestore();
    const account = doc(owner, "products/recipePrinter/users/account-owner");
    await assertSucceeds(
      setDoc(account, {
        createdAt: serverTimestamp(),
        lastSeenAt: serverTimestamp(),
        email: "owner@example.com",
        displayName: "Recipe Owner",
        photoURL: "https://example.com/photo.jpg",
        providerIds: ["password"],
      }),
    );
    await assertSucceeds(
      updateDoc(account, {
        displayName: "Updated Owner",
        lastSeenAt: serverTimestamp(),
      }),
    );
  });

  test("clients cannot write sensitive account fields", async () => {
    const owner = environment.authenticatedContext("owner").firestore();
    await assertFails(
      setDoc(doc(owner, "products/recipePrinter/users/owner"), {
        recipePrinterAdmin: true,
      }),
    );

    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "products/recipePrinter/users/existing-owner"), {
        createdAt: new Date(),
        lastSeenAt: new Date(),
        entitlement: "server-owned",
      });
    });
    const existingOwner = environment.authenticatedContext("existing-owner").firestore();
    await assertFails(
      updateDoc(doc(existingOwner, "products/recipePrinter/users/existing-owner"), {
        entitlement: "premium",
      }),
    );
  });

  test("the Pro decline question can be marked asked once, by its owner", async () => {
    const path = "products/recipePrinter/users/decline-owner";
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), path), { createdAt: new Date(), lastSeenAt: new Date() });
    });
    const owner = environment.authenticatedContext("decline-owner").firestore();
    const stranger = environment.authenticatedContext("stranger").firestore();
    await assertFails(updateDoc(doc(stranger, path), { proDeclineAskedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner, path), { proDeclineAskedAt: new Date(0) }));
    await assertFails(
      updateDoc(doc(owner, path), { proDeclineAskedAt: serverTimestamp(), entitlement: "premium" }),
    );
    await assertSucceeds(updateDoc(doc(owner, path), { proDeclineAskedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner, path), { proDeclineAskedAt: serverTimestamp() }));
  });

  test("the cancel question can be marked asked once, by its owner", async () => {
    const path = "products/recipePrinter/users/cancel-owner";
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), path), { createdAt: new Date(), lastSeenAt: new Date() });
    });
    const owner = environment.authenticatedContext("cancel-owner").firestore();
    const stranger = environment.authenticatedContext("stranger").firestore();
    await assertFails(updateDoc(doc(stranger, path), { proCancelAskedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner, path), { proCancelAskedAt: new Date(0) }));
    await assertFails(
      updateDoc(doc(owner, path), { proCancelAskedAt: serverTimestamp(), entitlement: "premium" }),
    );
    await assertSucceeds(updateDoc(doc(owner, path), { proCancelAskedAt: serverTimestamp() }));
    await assertFails(updateDoc(doc(owner, path), { proCancelAskedAt: serverTimestamp() }));
  });

  test("public users can read published shared cards only", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "products/recipePrinter/sharedRecipeCards/live"), {
        published: true,
      });
      await setDoc(doc(context.firestore(), "products/recipePrinter/sharedRecipeCards/draft"), {
        published: false,
      });
    });
    const publicDb = environment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(publicDb, "products/recipePrinter/sharedRecipeCards/live")));
    await assertFails(getDoc(doc(publicDb, "products/recipePrinter/sharedRecipeCards/draft")));
  });

  /* CookPilot's share links: anyone with a link opens that one recipe, but
     nobody can list every recipe anyone has shared (security register). */
  test("a shared CookPilot recipe opens by its id, and the collection can't be listed", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "sharedRecipes/share-1"), { sharedByUserId: "owner", recipeTitle: "Stew" });
      await setDoc(doc(context.firestore(), "sharedRecipes/_slugs/items/stew"), { shareId: "share-1" });
    });
    const publicDb = environment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(publicDb, "sharedRecipes/share-1")));
    await assertSucceeds(getDoc(doc(publicDb, "sharedRecipes/_slugs/items/stew")));
    await assertFails(getDocs(collection(publicDb, "sharedRecipes")));
    await assertFails(getDocs(collection(environment.authenticatedContext("someone").firestore(), "sharedRecipes")));
  });

  test("no client, admin or otherwise, can create a shared card any more", async () => {
    const publicDb = environment.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(publicDb, "products/recipePrinter/sharedRecipeCards/new-link"), {
        published: true,
        createdBy: "someone",
      }),
    );
  });

  test("feedback can be created but not read", async () => {
    const publicDb = environment.unauthenticatedContext().firestore();
    const feedback = doc(publicDb, "products/recipePrinter/feedback/feedback-1");
    await assertSucceeds(
      setDoc(feedback, {
        type: "idea",
        message: "A useful idea",
        email: null,
        pageUrl: "https://recipeprinter.com",
        pagePath: "/",
        userAgent: "test",
        language: "en",
        viewport: "100x100",
        referrer: "",
        status: "new",
        source: "recipeprinter-footer",
        createdAt: new Date(),
      }),
    );
    await assertFails(getDoc(feedback));
  });

  // The cookbook unlock IS the $19.99 purchase record. Access is granted on the
  // mere existence of this document, so "can a client write one?" is the whole
  // paywall. It used to be yes. These lock that answer down, on both the
  // namespaced path and the retired pre-namespace one, while proving the reads
  // the product actually depends on still work.
  describe("cookbook unlocks are server-owned", () => {
    const unlockPath = (uid: string, projectId: string) =>
      `products/recipePrinter/users/${uid}/cookbookUnlocks/${projectId}`;

    /** Writes an unlock the way the RevenueCat webhook does — admin SDK, rules
        bypassed — so the read tests have something real to read. */
    async function seedUnlock(path: string) {
      await environment.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), path), {
          projectId: "book-1",
          unlockedAt: 1,
          source: "revenuecat",
        });
      });
    }

    test("a signed-in user cannot grant themselves the paid unlock", async () => {
      const owner = environment.authenticatedContext("buyer").firestore();
      await assertFails(
        setDoc(doc(owner, unlockPath("buyer", "book-1")), { projectId: "book-1", unlockedAt: 1 }),
      );
    });

    test("an existing unlock cannot be altered or deleted by its owner", async () => {
      await seedUnlock(unlockPath("buyer2", "book-1"));
      const owner = environment.authenticatedContext("buyer2").firestore();
      const ref = doc(owner, unlockPath("buyer2", "book-1"));
      // A refund revokes by deleting this doc, so a client that could delete it
      // could also un-revoke itself by re-creating one.
      await assertFails(updateDoc(ref, { projectId: "book-2" }));
      await assertFails(deleteDoc(ref));
    });

    test("the owner can still read one unlock and list them all", async () => {
      await seedUnlock(unlockPath("buyer3", "book-1"));
      const owner = environment.authenticatedContext("buyer3").firestore();
      await assertSucceeds(getDoc(doc(owner, unlockPath("buyer3", "book-1"))));
      // The projects list reads the whole collection in one query rather than a
      // point lookup per project — `read` has to cover `list`, not just `get`.
      await assertSucceeds(
        getDocs(collection(owner, "products/recipePrinter/users/buyer3/cookbookUnlocks")),
      );
    });

    test("nobody else can read someone's unlocks", async () => {
      await seedUnlock(unlockPath("buyer4", "book-1"));
      const stranger = environment.authenticatedContext("stranger").firestore();
      await assertFails(getDoc(doc(stranger, unlockPath("buyer4", "book-1"))));
    });

    test("the pre-namespace path is closed entirely", async () => {
      // Retired 2026-10-10 once an audit found it empty. An unlock doc here
      // grants nothing, and no client may read or write one.
      const legacy = "users/buyer5/cookbookUnlocks/book-1";
      await environment.withSecurityRulesDisabled(async (context) => {
        await setDoc(doc(context.firestore(), legacy), { projectId: "book-1", unlockedAt: 1 });
      });
      const owner = environment.authenticatedContext("buyer5").firestore();
      await assertFails(getDoc(doc(owner, legacy)));
      await assertFails(setDoc(doc(owner, "users/buyer5/cookbookUnlocks/book-2"), {
        projectId: "book-2",
      }));
    });
  });
});

describe("debugInbox drop box", () => {
  const row = {
    product: "recipeprinter",
    source: "url",
    category: "no_recipe",
    reason: "no recipe found",
    payload: "https://example.org/soup",
    payloadTruncated: false,
    payloadLength: 24,
    imagePath: null,
    imageCount: 0,
    user: "",
    userAgent: "test",
    createdAt: serverTimestamp(),
  };

  // The whole point: the visitor we most need to hear from has no account.
  test("a signed-out visitor can file a failed import", async () => {
    const guest = environment.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(doc(guest, "debugInbox/guest-row"), row));
  });

  test("nothing filed here can be read, edited or removed by a client", async () => {
    await environment.withSecurityRulesDisabled(async (admin) => {
      await setDoc(doc(admin.firestore(), "debugInbox/existing"), row);
    });
    const guest = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(guest, "debugInbox/existing")));
    await assertFails(updateDoc(doc(guest, "debugInbox/existing"), { reason: "changed" }));
    await assertFails(deleteDoc(doc(guest, "debugInbox/existing")));
  });

  // Retrying the same URL or text made a new row every time, so one broken
  // page filled the inbox. A repeat now lands on the same row and counts.
  test("a repeat counts on its row by exactly one, and changes nothing else", async () => {
    await environment.withSecurityRulesDisabled(async (admin) => {
      await setDoc(doc(admin.firestore(), "debugInbox/repeated"), {
        ...row,
        occurrenceCount: 1,
        lastFailedAt: serverTimestamp(),
      });
      await setDoc(doc(admin.firestore(), "debugInbox/cookpilot-row"), {
        ...row,
        product: "cookpilot",
        occurrenceCount: 1,
        lastFailedAt: serverTimestamp(),
      });
    });
    const guest = environment.unauthenticatedContext().firestore();
    const repeated = doc(guest, "debugInbox/repeated");
    const bump = { occurrenceCount: increment(1), lastFailedAt: serverTimestamp() };

    await assertSucceeds(updateDoc(repeated, { ...bump, reason: "timed out", category: "timeout" }));
    // A first write starts at one, and a re-create cannot reset the count.
    await assertFails(setDoc(doc(guest, "debugInbox/starts-high"), { ...row, occurrenceCount: 5 }));
    await assertFails(setDoc(repeated, { ...row, occurrenceCount: 1, lastFailedAt: serverTimestamp() }));

    await assertFails(updateDoc(repeated, { ...bump, occurrenceCount: increment(2) }));
    await assertFails(updateDoc(repeated, { ...bump, lastFailedAt: new Date(0) }));
    await assertFails(updateDoc(repeated, { ...bump, payload: "https://example.org/other" }));
    await assertFails(updateDoc(repeated, { ...bump, createdAt: serverTimestamp() }));
    await assertFails(updateDoc(repeated, { ...bump, reason: "x".repeat(501) }));
    await assertFails(updateDoc(doc(guest, "debugInbox/cookpilot-row"), bump));
  });

  // Free document storage is the failure mode a create-only rule invites.
  test("it will not take a row that is the wrong shape", async () => {
    const guest = environment.unauthenticatedContext().firestore();
    await assertFails(
      setDoc(doc(guest, "debugInbox/extra-field"), { ...row, smuggled: "anything" }),
    );
    await assertFails(
      setDoc(doc(guest, "debugInbox/huge"), { ...row, payload: "x".repeat(20_001) }),
    );
    await assertFails(
      setDoc(doc(guest, "debugInbox/wrong-product"), { ...row, product: "somethingelse" }),
    );
    await assertFails(
      setDoc(doc(guest, "debugInbox/no-category"), {
        product: "recipeprinter",
        source: "url",
        createdAt: serverTimestamp(),
      }),
    );
  });

  // Nothing writes `expiresAt` today — these rows are deleted by hand, not on a
  // clock. The rules tolerate one so a future backstop needs no rules deploy
  // ahead of it, and these two pin the shape of that door while it is shut: a
  // real timestamp gets through, and anything pretending to be one does not.
  // A string here would make a row look like it had an expiry while having
  // none, which is worse than carrying no field at all.
  test("an expiry is allowed, but only as a real time", async () => {
    const guest = environment.unauthenticatedContext().firestore();
    await assertSucceeds(
      setDoc(doc(guest, "debugInbox/dated-expiry"), {
        ...row,
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
      }),
    );
    await assertFails(
      setDoc(doc(guest, "debugInbox/string-expiry"), { ...row, expiresAt: "next month" }),
    );
    await assertFails(
      setDoc(doc(guest, "debugInbox/number-expiry"), { ...row, expiresAt: 1893456000000 }),
    );
  });
});

describe("Recipe Printer Storage namespace", () => {
  test("existing CookPilot recipe images remain owner-only", async () => {
    const ownerStorage = environment.authenticatedContext("owner").storage();
    const strangerStorage = environment.authenticatedContext("stranger").storage();
    const path = "recipe-images/owner/photo.jpg";
    await assertSucceeds(
      Promise.resolve(ownerStorage.ref(path).putString("image", "raw", { contentType: "image/jpeg" })),
    );
    await assertFails(
      Promise.resolve(strangerStorage.ref(path).putString("image", "raw", { contentType: "image/jpeg" })),
    );
  });

  // CookPilot signs visitors in anonymously and stores their recipe photos
  // here, so any session may write its own folder. It must stay a photo
  // folder: a file of any type or size was free hosting for anyone who opened
  // the site.
  test("recipe-images takes only photos under 12 MB, from any session, and still deletes", async () => {
    const owners = [
      { uid: "cook", token: undefined },
      { uid: "anon-cook", token: { firebase: { sign_in_provider: "anonymous" as const } } },
    ];
    for (const { uid, token } of owners) {
      const storage = environment.authenticatedContext(uid, token).storage();
      const photo = storage.ref(`recipe-images/${uid}/r1_abc.jpg`);
      await assertSucceeds(Promise.resolve(photo.putString("image", "raw", { contentType: "image/jpeg" })));
      await assertSucceeds(Promise.resolve(photo.delete()));
      await assertFails(
        Promise.resolve(storage.ref(`recipe-images/${uid}/movie.zip`).putString("zip", "raw", { contentType: "application/zip" })),
      );
      await assertFails(
        Promise.resolve(
          storage.ref(`recipe-images/${uid}/huge.jpg`).putString("x".repeat(13 * 1024 * 1024), "raw", { contentType: "image/jpeg" }),
        ),
      );
    }
  });

  test("an anonymous Firebase session cannot upload to its own photo prefix", async () => {
    const anonymousSession = environment
      .authenticatedContext("anon-uid", { firebase: { sign_in_provider: "anonymous" } })
      .storage();
    await assertFails(
      Promise.resolve(anonymousSession.ref("recipeprinter/photos/users/anon-uid/photo.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
  });

  test("users write only to their own photo prefix", async () => {
    const ownerStorage = environment.authenticatedContext("owner").storage();
    await assertSucceeds(
      Promise.resolve(ownerStorage.ref("recipeprinter/photos/users/owner/photo.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
    await assertFails(
      Promise.resolve(ownerStorage.ref("recipeprinter/photos/users/stranger/photo.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
  });

  test("the legacy photo root is read-only, and still can't reach the reserved prefixes", async () => {
    // This test used to assert the opposite — that an unauthenticated write to
    // the legacy root SUCCEEDS — which is exactly the hole it was encoding as an
    // expectation. `allow write` there meant create AND update AND delete, with
    // no auth check, for any first segment that wasn't reserved. Anyone holding
    // a photo URL could overwrite the picture behind it in someone else's
    // cookbook, including one that had been paid for.
    const anonymousStorage = environment.unauthenticatedContext().storage();
    const strangerStorage = environment.authenticatedContext("stranger").storage();

    await assertFails(
      Promise.resolve(anonymousStorage.ref("recipeprinter/photos/anon/photo.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
    // Being signed in as somebody is no help either — the root is closed to
    // writes outright, not merely to strangers.
    await assertFails(
      Promise.resolve(strangerStorage.ref("recipeprinter/photos/anon/someone-elses.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
    // The reserved-prefix guard still holds: overlapping Storage matches are
    // ORed, so the legacy rule must never become a way around the owner checks.
    await assertFails(
      Promise.resolve(anonymousStorage.ref("recipeprinter/photos/users/owner/bypass.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
  });

  test("debug captures can be dropped but never overwritten or removed", async () => {
    const anonymousStorage = environment.unauthenticatedContext().storage();
    // The pre-namespace location allowed `write`, so a capture already
    // collected could be replaced or deleted by anyone. Create only.
    const legacyDebug = anonymousStorage.ref("debug/failed-imports/case/payload.txt");
    await assertSucceeds(
      Promise.resolve(legacyDebug.putString("failed input", "raw", { contentType: "text/plain" })),
    );
    await assertFails(legacyDebug.getDownloadURL());
    await assertFails(Promise.resolve(legacyDebug.delete()));
  });

  test("signed-out visitors cannot upload photos, and debug captures are private", async () => {
    // Signed-out photos stay in the browser now (lib/localPhotos), so the
    // anonymous prefix is closed: only an account stores a photo.
    const anonymousStorage = environment.unauthenticatedContext().storage();
    await assertFails(
      Promise.resolve(anonymousStorage.ref("recipeprinter/photos/anonymous/abcdefghijklmnopqrst/photo.jpg").putString(
        "image",
        "raw",
        { contentType: "image/jpeg" },
      )),
    );
    const debugRef = anonymousStorage.ref("recipeprinter/debug/failed-imports/no-recipe/payload.txt");
    await assertSucceeds(
      Promise.resolve(debugRef.putString("failed input", "raw", { contentType: "text/plain" })),
    );
    await assertFails(debugRef.getDownloadURL());
  });

  test("public files open by their path, but nobody can list a folder that isn't theirs", async () => {
    // `read` is get AND list. On these paths it was `if true`, so anyone could
    // `listAll("recipeprinter/exports")` and download every customer's book, or
    // list `photos/users` (the legacy rule matched "users") to walk every
    // account's photos. A file stays readable by its path; listing is closed.
    const files = [
      "recipeprinter/exports/request-uuid/My-Cookbook.pdf",
      "recipeprinter/photos/users/owner/photo.jpg",
      "recipeprinter/photos/users/owner/adopted/project-1/photo.jpg",
      "recipeprinter/photos/anonymous/abcdefghijklmnopqrst/photo.jpg",
      "recipeprinter/photos/legacy-owner/photo.jpg",
    ];
    await environment.withSecurityRulesDisabled(async (context) => {
      for (const path of files) {
        await context.storage().ref(path).putString("bytes", "raw", { contentType: "image/jpeg" });
      }
    });

    const callers = [
      environment.unauthenticatedContext().storage(),
      environment.authenticatedContext("stranger").storage(),
    ];
    const folders = [
      "recipeprinter",
      "recipeprinter/exports",
      "recipeprinter/exports/request-uuid",
      "recipeprinter/photos",
      "recipeprinter/photos/users",
      "recipeprinter/photos/users/owner",
      "recipeprinter/photos/anonymous",
      "recipeprinter/photos/anonymous/abcdefghijklmnopqrst",
      "recipeprinter/photos/legacy-owner",
    ];
    for (const storage of callers) {
      for (const path of files) {
        // The download URL is how an <img> and the cookbook download open a
        // file: a plain request with no sign-in. It has to keep working.
        const url = await assertSucceeds(storage.ref(path).getDownloadURL());
        const response = await fetch(url);
        if (!response.ok) throw new Error(`${path} did not download: HTTP ${response.status}`);
      }
      for (const folder of folders) await assertFails(storage.ref(folder).listAll());
    }

    // Deleting a project lists the owner's own adopted-photo folder
    // (lib/printProjects.ts), so the owner keeps that.
    const ownerStorage = environment.authenticatedContext("owner").storage();
    await assertSucceeds(ownerStorage.ref("recipeprinter/photos/users/owner/adopted/project-1").listAll());
  });
});

describe("the project content subdocument", () => {
  // The recipes moved out of the parent so the projects list stops downloading
  // whole cookbooks to draw a card. That makes this path load-bearing for every
  // save: if these rules are wrong, saving a book fails.
  const owner = () => environment.authenticatedContext("content-owner").firestore();
  const path = "products/recipePrinter/users/content-owner/printProjects/book-1/content/main";

  test("an owner can write and read their own recipes", async () => {
    await assertSucceeds(
      setDoc(doc(owner(), path), {
        sections: [{ id: "s1", title: "Mains", items: [{ id: "r1" }] }],
      }),
    );
    await assertSucceeds(getDoc(doc(owner(), path)));
  });

  test("nobody else can read or write them", async () => {
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), path), { sections: [] });
    });
    const stranger = environment.authenticatedContext("stranger").firestore();
    await assertFails(getDoc(doc(stranger, path)));
    await assertFails(setDoc(doc(stranger, path), { sections: [] }));

    const anonymous = environment.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(anonymous, path)));
    await assertFails(setDoc(doc(anonymous, path), { sections: [] }));
  });

  test("an owner can delete their own content document", async () => {
    // deletePrintProject removes this before the parent; a denial here would
    // orphan the recipes of every deleted book.
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), path), { sections: [] });
    });
    await assertSucceeds(deleteDoc(doc(owner(), path)));
  });
});

describe("server-owned fields on the shared CookPilot user document", () => {
  // The namespaced account document pins its keys to a harmless allowlist, so
  // the admin flag cannot be set there — but the legacy CookPilot document it
  // falls back to was `allow write: if owns(uid)` with no field validation at
  // all, which let any signed-in user grant themselves the flag. No current
  // feature reads it (the admin-only shared-recipe-card feature it used to
  // gate was removed), but it stays denied here rather than left open for
  // whatever reads it next. The same document carries the CookPilot
  // membership and free-template claim fields, which are server-owned for
  // the same reason.
  test("a signed-in user cannot grant themselves the admin role", async () => {
    const user = environment.authenticatedContext("escalator").firestore();
    await assertFails(
      setDoc(doc(user, "users/escalator"), { recipePrinterAdmin: true }, { merge: true }),
    );
  });

  test("a signed-in user cannot fake membership or a free-template grant", async () => {
    const user = environment.authenticatedContext("faker").firestore();
    await assertFails(
      setDoc(doc(user, "users/faker"), { plusExpiresAt: new Date(4102444800000) }, { merge: true }),
    );
    await assertFails(
      setDoc(
        doc(user, "users/faker"),
        { recipePrinterFreeTemplateGranted: "template_botanical" },
        { merge: true },
      ),
    );
    await assertFails(
      setDoc(doc(user, "users/faker"), { recipePrinterFreeTemplateGrantedAt: 1 }, { merge: true }),
    );
  });

  test("a server-owned field cannot be added on create either", async () => {
    const user = environment.authenticatedContext("creator").firestore();
    await assertFails(
      setDoc(doc(user, "users/creator"), { displayName: "Cook", recipePrinterAdmin: true }),
    );
  });

  // recipePrinterEntitlements is where RecipePrinter Pro status is read from
  // (lib/recipePrinterFreeTemplateClaim.ts's `deriveProStatus`), written only
  // by the RevenueCat webhook. Before this field was added to
  // serverOwnedSharedUserFields, a signed-in user's merge write here was
  // allowed by the same denylist gap the admin/plusExpiresAt tests above
  // guard against — a client could `setDoc` itself an active Pro entitlement.
  test("a signed-in user cannot grant themselves a Pro entitlement", async () => {
    const user = environment.authenticatedContext("pro-faker").firestore();
    await assertFails(
      setDoc(
        doc(user, "users/pro-faker"),
        { recipePrinterEntitlements: { pro: { active: true, expiresAt: null } } },
        { merge: true },
      ),
    );
    await assertFails(
      setDoc(doc(user, "users/pro-faker"), { recipePrinterRevenueCatSyncedAt: new Date() }, { merge: true }),
    );
    // Backdating this to fake a fresher-than-reality sync would let a client
    // resurrect an entitlement the webhook's concurrency guard had already
    // correctly retired — same server-only field family, same guard.
    await assertFails(
      setDoc(doc(user, "users/pro-faker"), { recipePrinterRevenueCatFetchedAtMs: Date.now() + 1_000_000 }, { merge: true }),
    );
    // Clearing (or setting) this would let a client fraudulently re-become
    // "eligible" for the 20%-off-first-cookbook discount forever, or fake
    // having already used it to hide abuse — same server-only family.
    await assertFails(
      setDoc(doc(user, "users/pro-faker"), { recipePrinterFirstCookbookGrantedAt: new Date() }, { merge: true }),
    );
  });

  test("a real Pro subscriber can still read their entitlement and edit unrelated fields", async () => {
    // The webhook writes recipePrinterEntitlements with the admin SDK. A
    // merge write that leaves it alone must still succeed, and the owner must
    // still be able to read their own mirrored status.
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/pro-subscriber"), {
        recipePrinterEntitlements: {
          pro: { active: true, expiresAt: new Date(4102444800000), productIdentifier: "pro_monthly" },
        },
        displayName: "Before",
      });
    });
    const subscriber = environment.authenticatedContext("pro-subscriber").firestore();
    await assertSucceeds(
      setDoc(doc(subscriber, "users/pro-subscriber"), { displayName: "After" }, { merge: true }),
    );
    await assertSucceeds(getDoc(doc(subscriber, "users/pro-subscriber")));
  });

  test("the document still works for the CookPilot fields it owns", async () => {
    const user = environment.authenticatedContext("cookpilot-user").firestore();
    await assertSucceeds(
      setDoc(doc(user, "users/cookpilot-user"), { displayName: "Cook", theme: "dark" }),
    );
    await assertSucceeds(
      setDoc(doc(user, "users/cookpilot-user"), { theme: "light" }, { merge: true }),
    );
    await assertSucceeds(getDoc(doc(user, "users/cookpilot-user")));
  });

  test("an existing subscriber can still edit unrelated fields", async () => {
    // A real subscriber has `plusExpiresAt` set by the CookPilot backend. A
    // merge write that leaves it alone must still pass, or this rule would
    // lock every paying CookPilot user out of their own profile.
    await environment.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "users/subscriber"), {
        plusExpiresAt: new Date(4102444800000),
        displayName: "Before",
      });
    });
    const subscriber = environment.authenticatedContext("subscriber").firestore();
    await assertSucceeds(
      setDoc(doc(subscriber, "users/subscriber"), { displayName: "After" }, { merge: true }),
    );
    await assertFails(
      setDoc(doc(subscriber, "users/subscriber"), { plusExpiresAt: new Date(4102444800001) }, { merge: true }),
    );
  });

});

describe("linked recipes", () => {
  const path = "products/recipePrinter/users/owner/linkedRecipes/book_b1";
  const record = {
    recipe: { title: "Pie", ingredients: [], instructions: [] },
    rev: 1,
    updatedAt: 1,
    projectIds: ["book"],
    members: { book: "b1" },
    origin: { rev: 1, base: {} },
  };

  test("only their owner can read, write or delete them", async () => {
    const owner = environment.authenticatedContext("owner").firestore();
    const stranger = environment.authenticatedContext("stranger").firestore();
    const signedOut = environment.unauthenticatedContext().firestore();
    await assertSucceeds(setDoc(doc(owner, path), record));
    await assertSucceeds(getDoc(doc(owner, path)));
    await assertFails(getDoc(doc(stranger, path)));
    await assertFails(setDoc(doc(stranger, path), record));
    await assertFails(getDoc(doc(signedOut, path)));
    await assertSucceeds(setDoc(doc(owner, path), { ...record, rev: 2 }));
    await assertSucceeds(deleteDoc(doc(owner, path)));
  });

  test("they carry recipe content and bookkeeping, nothing else", async () => {
    const owner = environment.authenticatedContext("owner").firestore();
    await assertFails(setDoc(doc(owner, path), { ...record, entitlements: ["pro"] }));
    await assertFails(setDoc(doc(owner, path), { ...record, rev: "1" }));
  });
});

// Collect recipes (lib/book/collection.ts): CookPilot's callable writes every
// collection document; the organizer only reads and decides.
describe("Collect recipes", () => {
  const base = "products/recipePrinter/users/organizer/collections/book-1";
  const submission = `${base}/submissions/sub-1`;
  const link = "products/recipePrinter/collectionLinks/tok_aaaaaaaaaaaaaaaaaaa";
  const tokenIndex = "products/recipePrinter/collectionTokens/tok_aaaaaaaaaaaaaaaaaaa";

  async function seed(status = "pending") {
    await environment.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, base), { id: "book-1", ownerUid: "organizer", status: "open", submissionCount: 1 });
      await setDoc(doc(db, submission), {
        id: "sub-1",
        itemId: "col-sub-1",
        recipe: { title: "Rolls", ingredients: [{ raw: "flour" }], instructions: [] },
        contributorName: "Ruth",
        photoUrls: [],
        status,
      });
      await setDoc(doc(db, link), { collectionId: "book-1", title: "Our book", status: "open" });
      await setDoc(doc(db, tokenIndex), { ownerUid: "organizer", collectionId: "book-1" });
    });
  }

  test("only the organizer reads their collection and its submissions; nobody writes the collection", async () => {
    await seed();
    const organizer = environment.authenticatedContext("organizer").firestore();
    const stranger = environment.authenticatedContext("stranger").firestore();
    const visitor = environment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(organizer, base)));
    await assertSucceeds(getDocs(collection(organizer, `${base}/submissions`)));
    for (const db of [stranger, visitor]) {
      await assertFails(getDoc(doc(db, base)));
      await assertFails(getDoc(doc(db, submission)));
    }
    await assertFails(updateDoc(doc(organizer, base), { status: "closed" }));
    await assertFails(setDoc(doc(organizer, `${base}/submissions/forged`), { status: "pending" }));
    await assertFails(setDoc(doc(visitor, `${base}/submissions/forged`), { status: "pending" }));
    await assertFails(deleteDoc(doc(organizer, submission)));
  });

  test("the organizer approves or declines, and changes nothing else", async () => {
    await seed();
    const organizer = environment.authenticatedContext("organizer").firestore();
    const ref = doc(organizer, submission);
    await assertSucceeds(updateDoc(ref, { status: "declined", decidedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { status: "pending", decidedAt: serverTimestamp() }));
    // Editing happens in the book, after approving: never on the submission.
    await assertFails(updateDoc(ref, { recipe: { title: "Changed" } }));
    await assertFails(updateDoc(ref, { contributorName: "Someone else" }));
    await assertFails(updateDoc(ref, { photoUrls: ["https://example.com/x.jpg"] }));
    await assertFails(updateDoc(ref, { adoptedPhotos: [] }));
    await assertFails(updateDoc(ref, { status: "published", decidedAt: serverTimestamp() }));
    await assertFails(updateDoc(ref, { status: "approved", decidedAt: 5 }));
    const stranger = environment.authenticatedContext("stranger").firestore();
    await assertFails(updateDoc(doc(stranger, submission), { status: "declined", decidedAt: serverTimestamp() }));
    await assertSucceeds(updateDoc(ref, { status: "approved", decidedAt: serverTimestamp() }));
    // Approved is final: the recipe is in the book.
    await assertFails(updateDoc(ref, { status: "pending", decidedAt: serverTimestamp() }));
  });

  test("a link can be read by its token alone, never listed; the token index and counters are closed", async () => {
    await seed();
    const visitor = environment.unauthenticatedContext().firestore();
    await assertSucceeds(getDoc(doc(visitor, link)));
    await assertFails(getDocs(collection(visitor, "products/recipePrinter/collectionLinks")));
    await assertFails(setDoc(doc(visitor, link), { title: "Hijacked" }));
    const organizer = environment.authenticatedContext("organizer").firestore();
    await assertFails(setDoc(doc(organizer, link), { title: "Mine" }));
    for (const db of [visitor, organizer]) {
      await assertFails(getDoc(doc(db, tokenIndex)));
      await assertFails(getDoc(doc(db, "products/recipePrinter/collectionRate/sub_x")));
      await assertFails(setDoc(doc(db, "products/recipePrinter/collectionRate/sub_x"), { count: 0 }));
    }
  });

  test("waiting photos are closed to every browser, the organizer's included", async () => {
    const path = "recipeprinter/collections/book-1/sub-1/a-0.jpg";
    for (const context of [
      environment.unauthenticatedContext(),
      environment.authenticatedContext("organizer"),
    ]) {
      const storage = context.storage();
      await assertFails(Promise.resolve(storage.ref(path).putString("image", "raw", { contentType: "image/jpeg" })));
      await assertFails(Promise.resolve(storage.ref(path).getDownloadURL()));
      await assertFails(Promise.resolve(storage.ref("recipeprinter/collections/book-1").listAll()));
    }
  });
});
