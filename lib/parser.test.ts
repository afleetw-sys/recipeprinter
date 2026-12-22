import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ImportError } from "@/lib/parser";
import { parseImages, parseText, parseUrlAll } from "@/lib/parser";
import { CONNECTION_BLOCKED_COPY, OUR_SIDE_FAILURE_COPY } from "@/lib/importFailureReason";
import { connectionBlocksGoogle, resetConnectionBlockForTests } from "@/lib/googleReachability";

// What these tests are about is one decision: after `/api/parse` fails, do we
// go on to run CookPilot's parser AGAIN through its client callable? The route
// already calls that same parser server-side, so an unconditional retry means
// the cook waits through two full parses to reach one answer. `parserExhausted`
// is the route telling us the parser already answered.
//
// So the callable is a spy and the assertion is usually its call count. The
// modules underneath (Firebase Functions, Storage) are irrelevant here and are
// mocked to nothing.

const callable = vi.hoisted(() => vi.fn());

vi.mock("firebase/functions", () => ({
  httpsCallable: () => callable,
}));
vi.mock("@/lib/firebase/functions", () => ({ getFns: () => ({}) }));
vi.mock("@/lib/anonymousOwner", () => ({ anonymousOwnerId: () => "anon-test" }));

/** Whether this browser can get an App Check token. Gets one unless a test says otherwise. */
const appCheckToken = vi.hoisted(() => vi.fn());
vi.mock("firebase/app-check", () => ({ getToken: appCheckToken }));
vi.mock("@/lib/firebase/appCheck", () => ({ currentAppCheck: () => ({}) }));

const COOKPILOT_RESULT = {
  data: {
    recipe: {
      title: "Fallback Borscht",
      ingredientSections: [{ title: undefined, ingredients: [{ name: "beets", amount: "2" }] }],
      instructionSections: [{ title: undefined, instructions: [{ text: "Simmer." }] }],
    },
  },
};

/** Stubs `/api/parse` with one response. */
function routeReplies(status: number, body: Record<string, unknown>) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      status,
      json: async () => body,
    })),
  );
}

beforeEach(() => {
  callable.mockReset();
  callable.mockResolvedValue(COOKPILOT_RESULT);
  appCheckToken.mockReset();
  appCheckToken.mockResolvedValue({ token: "valid" });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("parseUrlAll — CookPilot fallback suppression", () => {
  it("returns the route's recipes without touching the callable", async () => {
    routeReplies(200, {
      success: true,
      recipes: [{ title: "Route Borscht", ingredients: [], instructions: [] }],
    });

    const recipes = await parseUrlAll("example.com/borscht");

    expect(recipes).toHaveLength(1);
    expect(recipes[0].title).toBe("Route Borscht");
    expect(callable).not.toHaveBeenCalled();
  });

  it("does not route around our own rate limit by calling the parser directly", async () => {
    // The fallback reaches the same paid parser the 429 was protecting, so a
    // retry here would spend exactly the budget the limit defends.
    routeReplies(429, {
      success: false,
      error: "That's a lot of imports at once. Wait a moment and try again.",
      rateLimited: true,
    });

    await expect(parseUrlAll("example.com/borscht")).rejects.toThrow(ImportError);
    expect(callable).not.toHaveBeenCalled();
  });

  it("still falls back when the recipe SITE rate-limits us", async () => {
    // A 429 from the website is not our limiter: CookPilot's parser egresses
    // from somewhere else and may not be blocked, so this retry is worth it.
    routeReplies(429, {
      success: false,
      error: "This website wouldn't let us read the recipe.",
    });

    const recipes = await parseUrlAll("example.com/borscht");

    expect(recipes[0].title).toBe("Fallback Borscht");
    expect(callable).toHaveBeenCalledTimes(1);
  });

  it("does not re-run the parser when the route says it already found nothing", async () => {
    routeReplies(422, {
      success: false,
      error: "We couldn't find a complete recipe on that page.",
      parserExhausted: true,
    });

    await expect(parseUrlAll("example.com/not-a-recipe")).rejects.toThrow(ImportError);
    expect(callable).not.toHaveBeenCalled();
  });

  it("surfaces the parser's own reason for a page it cannot read, and stops", async () => {
    // A post the platform withholds without a login, or a bot-challenge wall.
    // The fallback reaches the same parser, which fetches the same page from the
    // same place, so retrying can only reproduce the wall — and the message the
    // route passed through names the obstacle and what to do instead, which a
    // generic "couldn't import" would throw away.
    routeReplies(422, {
      success: false,
      error:
        "Facebook won't show this post without an account — usually that means " +
        "it's age-restricted. Open it in the Facebook app and paste the " +
        "ingredients and steps instead.",
      parserExhausted: true,
    });

    await expect(parseUrlAll("facebook.com/share/r/abc123")).rejects.toThrow(
      /age-restricted/,
    );
    expect(callable).not.toHaveBeenCalled();
  });

  it("still falls back when the route never consulted the parser", async () => {
    // No `parserExhausted`: the deployment has no server-side parser configured,
    // so the route only managed a JSON-LD read. The callable is the first time
    // the real parser sees this URL, and it's the whole reason the fallback
    // exists — suppressing it here would break import on those deployments.
    routeReplies(422, {
      success: false,
      error: "We couldn't find a complete recipe on that page.",
    });

    const recipes = await parseUrlAll("example.com/borscht");

    expect(callable).toHaveBeenCalledTimes(1);
    expect(recipes[0].title).toBe("Fallback Borscht");
  });

  it("falls back when the route itself is unreachable", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      }),
    );

    const recipes = await parseUrlAll("example.com/borscht");

    expect(callable).toHaveBeenCalledTimes(1);
    expect(recipes[0].title).toBe("Fallback Borscht");
  });

  it("keeps not retrying a rejected input (400)", async () => {
    routeReplies(400, { success: false, error: "That doesn't look like a valid URL." });

    await expect(parseUrlAll("example.com/nope")).rejects.toThrow(ImportError);
    expect(callable).not.toHaveBeenCalled();
  });
});

describe("parseUrlAll — analytics buckets for suppressed retries", () => {
  // Suppressing the retry means these statuses now end at parseUrlAll's own
  // throw instead of being categorized by `friendlyError` on the way out of the
  // fallback. The bucket has to come out the same either way, or the closed
  // vocabulary stops being comparable across the two paths.
  const cases: Array<[number, string]> = [
    [422, "no_recipe"],
    [404, "not_found"],
    [403, "blocked"],
    [429, "blocked"],
    [413, "too_large"],
    [504, "timeout"],
    [502, "backend_unavailable"],
  ];

  for (const [status, category] of cases) {
    it(`reports ${status} as ${category}`, async () => {
      routeReplies(status, { success: false, error: "nope", parserExhausted: true });

      await expect(parseUrlAll("example.com/x")).rejects.toMatchObject({ code: category });
      expect(callable).not.toHaveBeenCalled();
    });
  }
});

describe("parseUrlAll — links answered without a parse", () => {
  // The whole point of the search-page check is that it costs nothing: no
  // request to our route, no callable, no 55-second wait, no slot off a rate
  // limit that exists to protect a paid parser. So the assertion is that
  // neither transport was touched, not just that it threw.
  it("turns a search results page away before any request goes out", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(
      parseUrlAll("https://www.google.com/search?q=oatmeal+scotchie+bars+jelly+roll+pan"),
    ).rejects.toMatchObject({
      code: "search_page",
      message:
        "That looks like a search results page. Copy the link from the recipe you want and paste it here.",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(callable).not.toHaveBeenCalled();
  });

  it("follows a search engine's redirect wrapper to the recipe behind it", async () => {
    // Same host as the case above. Only the path tells them apart, so this is
    // the test that would catch a rule that turned saves into rejections.
    routeReplies(200, {
      success: true,
      recipes: [{ title: "Oatmeal Scotchies", ingredients: ["oats"], instructions: ["Bake."] }],
    });

    const recipes = await parseUrlAll(
      "https://www.google.com/url?q=https%3A%2F%2Fsallysbakingaddiction.com%2Foatmeal-scotchies%2F&sa=U",
    );

    expect(recipes).toHaveLength(1);
    const body = JSON.parse(String((vi.mocked(fetch).mock.calls[0]?.[1] as RequestInit)?.body));
    expect(body.url).toBe("https://sallysbakingaddiction.com/oatmeal-scotchies/");
  });
});

describe("parseText — CookPilot reads the paste", () => {
  // Pasted text is read by CookPilot's shared parser only. The local fallback
  // that used to read it here was deleted once the shared parser handled every
  // case it did (CookPilot: functions/src/__tests__/recipePrinterTextFallback.test.ts).
  const PASTE = "Banana Bread\n2 cups flour\n1, Bake it.";

  it("returns the recipe CookPilot found", async () => {
    const recipe = await parseText(PASTE);
    expect(recipe.title).toBe("Fallback Borscht");
  });

  it("puts a link CookPilot found in the paste into the recipe's source", async () => {
    callable.mockResolvedValue({
      data: { ...COOKPILOT_RESULT.data, sourceURL: "https://www.example.com/banana-bread" },
    });

    const recipe = await parseText(`${PASTE}\nwww.example.com/banana-bread`);

    expect(recipe.sourceUrl).toBe("https://www.example.com/banana-bread");
  });

  it("leaves the source empty when CookPilot found no link", async () => {
    const recipe = await parseText(PASTE);
    expect(recipe.sourceUrl).toBeUndefined();
  });

  it("keeps the paste's notes section as the recipe's note", async () => {
    callable.mockResolvedValue({
      data: { recipe: { ...COOKPILOT_RESULT.data.recipe, notes: "Keeps for three days." } },
    });

    const recipe = await parseText(PASTE);

    expect(recipe.note).toBe("Keeps for three days.");
  });

  it("carries CookPilot's total time", async () => {
    callable.mockResolvedValue({
      data: { recipe: { ...COOKPILOT_RESULT.data.recipe, totalTime: "2 hours" } },
    });

    const recipe = await parseText(PASTE);

    expect(recipe.totalTime).toBe("2 hours");
  });

  it("says there is no recipe when CookPilot finds none", async () => {
    callable.mockResolvedValue({ data: {} });

    await expect(parseText("Hey there\nAre you free on Thursday?")).rejects.toThrow(
      /couldn't pick a recipe/i,
    );
  });

  it("does not blame the text when the backend is unreachable", async () => {
    callable.mockRejectedValue(
      Object.assign(new Error("App Check token is invalid"), { code: "functions/unauthenticated" }),
    );

    await expect(parseText(PASTE)).rejects.not.toThrow(/couldn't pick a recipe/i);
  });

  it("does not route around the import limit", async () => {
    callable.mockRejectedValue(
      Object.assign(new Error("Text parsing limit of 20 per hour"), {
        code: "functions/resource-exhausted",
      }),
    );

    await expect(parseText(PASTE)).rejects.toMatchObject({ code: "rate_limited" });
  });

  // A cook who types ½ (or iOS, which turns 1/2 into it) sees ½ on the card,
  // not 1/2. CookPilot reads every one of these (checked against its parser
  // 2026-12-14), so the paste goes as typed.
  it("sends the paste as typed, its fractions included", async () => {
    const paste = "Shortbread\n1½ cups flour\n½ cup butter\n1⁄2 tsp salt\n2 ¾ tbsp sugar\n⅓ cup milk";
    await parseText(paste);

    expect(callable).toHaveBeenLastCalledWith(expect.objectContaining({ caption: paste, transcript: paste }));
  });
});

describe("parseText — a paste with a link in it", () => {
  // CookPilot follows a link in a paste it could not read strongly, and answers
  // with the page behind it (`parser.source: "social-outbound-link"`). The
  // cook's own version was replaced by the website's, notes and all. So the
  // paste is read on its own words first (`followLinks: false`, R2), and the
  // link is followed only when those hold no recipe.
  const LINKED_PAGE = {
    data: {
      recipe: {
        title: "The Blog's Classic Beef Stew",
        description: "The blog's own introduction.",
        notes: "The blogger's own notes.",
        ingredientSections: [{ ingredients: [{ name: "celery", amount: "4", unit: "stalks" }] }],
        instructionSections: [{ instructions: [{ text: "The blog's method." }] }],
      },
      sourceURL: "https://www.example-blog.org/stew",
      parser: { source: "social-outbound-link" },
    },
  };
  const PASTE_WITH_LINK =
    "My version of the stew, no celery\nfrom https://www.example-blog.org/stew\n\n2 lb beef\n1 onion\n\nBrown the beef and simmer 3 hours.";

  it("keeps the cook's recipe, and the link only as its source", async () => {
    callable.mockResolvedValueOnce({
      data: {
        recipe: {
          title: "My Version Of The Stew",
          notes: "No celery.",
          ingredientSections: [{ ingredients: [{ name: "beef", amount: "2", unit: "lb" }] }],
          instructionSections: [{ instructions: [{ text: "Brown the beef and simmer 3 hours." }] }],
        },
        sourceURL: "https://www.example-blog.org/stew",
        parser: { source: "social-ai" },
      },
    });

    const recipe = await parseText(PASTE_WITH_LINK);

    expect(recipe.title).toBe("My Version Of The Stew");
    expect(recipe.note).toBe("No celery.");
    expect(recipe.sourceUrl).toBe("https://www.example-blog.org/stew");
    // One call, following nothing.
    expect(callable).toHaveBeenCalledTimes(1);
    expect(callable.mock.calls[0][0]).toMatchObject({ followLinks: false });
  });

  it("takes the linked page as a website's recipe when the paste holds none of its own", async () => {
    callable
      .mockRejectedValueOnce(
        Object.assign(new Error("We couldn't find a recipe in this post"), {
          code: "functions/not-found",
          details: { reason: "no-recipe-in-caption" },
        }),
      )
      .mockResolvedValueOnce(LINKED_PAGE);

    const recipe = await parseText("You have to try this one\nhttps://www.example-blog.org/stew");

    // Its own words first, then once more following the link.
    expect(callable).toHaveBeenCalledTimes(2);
    expect(callable.mock.calls[0][0]).toMatchObject({ followLinks: false });
    expect(callable.mock.calls[1][0]).not.toHaveProperty("followLinks");

    expect(recipe.title).toBe("The Blog's Classic Beef Stew");
    expect(recipe.sourceUrl).toBe("https://www.example-blog.org/stew");
    // A website's writing is never kept as the cook's.
    expect(recipe.note).toBeUndefined();
    expect(recipe.description).toBeUndefined();
  });
});

// The route sees the actual response headers and body, so it is the only place
// that can tell a bot wall from a paywall from a 404. These cover the client
// half of that: preferring the route's answer over its own status guess, and
// not dropping the vendor on the way out.
describe("parseUrlAll — the route's own verdict", () => {
  const BLOCKED_BODY = {
    success: false,
    error: "This site blocks anything automated from reading it.",
    failure: "blocked",
    botWall: { vendor: "cloudflare" },
  };

  it("tries the callable only when the route never reached CookPilot", async () => {
    // No `parserExhausted` means this deployment has no parser configured, so
    // the callable is a FIRST attempt rather than a second paid one.
    routeReplies(403, BLOCKED_BODY);

    await expect(parseUrlAll("smittenkitchen.com/borscht")).resolves.toHaveLength(1);
    expect(callable).toHaveBeenCalledOnce();
  });

  it("keeps the fingerprinted vendor when the callable fails too", async () => {
    routeReplies(403, BLOCKED_BODY);
    callable.mockRejectedValue(Object.assign(new Error("The site refused us."), { code: "unavailable", details: { status: 403 } }));

    const err = await parseUrlAll("smittenkitchen.com/borscht").catch((e) => e);

    expect(err).toBeInstanceOf(ImportError);
    expect(err.code).toBe("blocked");
    expect(err.meta).toMatchObject({ botVendor: "cloudflare" });
  });

  // The double-billing case. CookPilot reaches sites through a paid scraping
  // account, and the callable is a second full parse with its own trip to it.
  // A walled import used to pay the expensive rung twice.
  it("never re-parses a wall CookPilot already paid to look at", async () => {
    routeReplies(422, { ...BLOCKED_BODY, parserExhausted: true });

    const err = await parseUrlAll("smittenkitchen.com/borscht").catch((e) => e);

    expect(callable).not.toHaveBeenCalled();
    expect(err.code).toBe("blocked");
    expect(err.meta).toMatchObject({ botVendor: "cloudflare" });
  });

  // A 200 interstitial answers 422 like an ordinary empty page does, so the
  // status alone would put it in `no_recipe` — the bucket this whole change
  // exists to stop contaminating.
  it("prefers the route's verdict over the status it arrived with", async () => {
    routeReplies(422, { ...BLOCKED_BODY, parserExhausted: true });

    const err = await parseUrlAll("smittenkitchen.com/borscht").catch((e) => e);

    expect(err.code).toBe("blocked");
  });

  it("does not re-parse a placeholder host", async () => {
    // Answered from the URL's shape by the route, before anything is spent.
    routeReplies(400, {
      success: false,
      error: "example.com is the address the web uses in its own examples.",
      failure: "placeholder",
    });

    const err = await parseUrlAll("example.com/borscht").catch((e) => e);

    expect(callable).not.toHaveBeenCalled();
    expect(err.code).toBe("placeholder");
  });

  it("falls back to the status when the route names no verdict", async () => {
    // A deploy that predates the field, or a fetch that never reached us.
    routeReplies(404, { success: false, error: "We couldn't find that page.", parserExhausted: true });

    const err = await parseUrlAll("smittenkitchen.com/borscht").catch((e) => e);

    expect(err.code).toBe("not_found");
    expect(err.meta).toBeUndefined();
  });
});

// CookPilot names the cause of every failure it understands in
// `details.reason` and writes the sentence for the cook in `message`. The code
// alone used to decide the copy here, so a paywall, a Facebook login, a private
// pin and a PDF all became "this site blocks anything automated", and "the
// recipe is in the comments" became generic no-recipe advice.
describe("parseUrlAll — a callable failure CookPilot explained", () => {
  it("shows CookPilot's message, whatever the code", async () => {
    const explained: Array<[code: string, reason: string, message: string, bucket: string]> = [
      ["failed-precondition", "paywall", "That page is behind a paywall or sign-in.", "blocked"],
      ["failed-precondition", "pdf-not-supported", "This link opens a PDF, and we can't read PDFs yet.", "blocked"],
      ["failed-precondition", "pin-unavailable", "Pinterest won't show us this pin.", "blocked"],
      ["not-found", "recipe-in-comments", "We read this post, but it says the recipe is in the comments.", "no_recipe"],
      ["not-found", "page-not-found", "We couldn't find that page, the link may be cut off.", "not_found"],
      ["unavailable", "site-refused", "That website wouldn't let us read this page.", "blocked"],
      ["deadline-exceeded", "timed-out", "That page took too long to load.", "timeout"],
    ];
    for (const [code, reason, message, bucket] of explained) {
      // The route never answered, so the callable is the one that speaks.
      vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
      callable.mockReset();
      callable.mockRejectedValue(
        Object.assign(new Error(message), { code: `functions/${code}`, details: { reason } }),
      );

      const err = await parseUrlAll("example-blog.org/stew").catch((e) => e);

      expect(err, reason).toBeInstanceOf(ImportError);
      expect(err.message, reason).toBe(message);
      expect(err.code, reason).toBe(bucket);
    }
  });
});

// 2026-12-03: a 125-recipe paste went over parseSocialRecipe's length cap.
// CookPilot answered invalid-argument with reason "text-too-long" and a
// sentence saying to paste one recipe at a time, but only the link import read
// `details.reason`, so the cook was told to try again, which can never work.
describe("pasted text and photos — a failure CookPilot explained", () => {
  const imports: Array<[string, () => Promise<unknown>]> = [
    ["pasted text", () => parseText("Ingredients\n2 cups flour\nInstructions\nBake it.")],
    ["photos", () => parseImages(["data:image/jpeg;base64,AAAA"])],
    ["a PDF", () => parseImages(["data:image/jpeg;base64,AAAA"], { fromPdf: true })],
  ];
  const explained: Array<[code: string, reason: string, message: string]> = [
    ["invalid-argument", "text-too-long", "That's more text than we can read at once."],
    ["failed-precondition", "paywall", "That page is behind a paywall or sign-in."],
    ["resource-exhausted", "output-too-long", "That was more than we can read in one go."],
  ];

  it.each(imports)("%s: shows CookPilot's message, whatever the code", async (_, run) => {
    for (const [code, reason, message] of explained) {
      callable.mockReset();
      callable.mockRejectedValue(
        Object.assign(new Error(message), { code: `functions/${code}`, details: { reason } }),
      );

      const failure = (await run().catch((err: unknown) => err)) as ImportError;

      expect(failure, reason).toBeInstanceOf(ImportError);
      expect(failure.message, reason).toBe(message);
      expect(failure.meta?.errorDetail, reason).toContain(reason);
    }
  });
});

// The Firebase Functions SDK ends every error it builds from a backend answer
// with the HTTP status: "…paste one recipe at a time. [400]" reached a cook on
// 2026-12-13. CookPilot's sentence is shown as written, so the status is taken
// off it, on every import path and whatever the status.
describe("a failure CookPilot explained never shows the HTTP status", () => {
  const imports: Array<[string, () => Promise<unknown>]> = [
    ["a link", () => parseUrlAll("example-blog.org/stew")],
    ["pasted text", () => parseText("Ingredients\n2 cups flour\nInstructions\nBake it.")],
    ["photos", () => parseImages(["data:image/jpeg;base64,AAAA"])],
    ["a PDF", () => parseImages(["data:image/jpeg;base64,AAAA"], { fromPdf: true })],
  ];
  const explained: Array<[code: string, status: number, reason: string, message: string]> = [
    ["invalid-argument", 400, "text-too-long", "That's more text than we can read at once."],
    ["permission-denied", 403, "site-refused", "That website wouldn't let us read this page."],
    ["not-found", 404, "recipe-in-comments", "We read this post, but it says the recipe is in the comments."],
    ["resource-exhausted", 429, "output-too-long", "That was more than we can read in one go."],
    ["unavailable", 503, "site-refused", "That website wouldn't let us read this page."],
    ["deadline-exceeded", 504, "timed-out", "That page took too long to load."],
  ];

  it.each(imports)("%s", async (_, run) => {
    for (const [code, status, reason, message] of explained) {
      vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
      callable.mockReset();
      callable.mockRejectedValue(
        Object.assign(new Error(`${message} [${status}]`), { code: `functions/${code}`, details: { reason } }),
      );

      const failure = (await run().catch((err: unknown) => err)) as ImportError;

      expect(failure, `${reason} ${status}`).toBeInstanceOf(ImportError);
      expect(failure.message, `${reason} ${status}`).not.toMatch(/\[\d{3}\]/);
    }
  });
});

describe("parseImages — a photographed card's notes", () => {
  afterEach(() => callable.mockReset());

  it("keeps the card's notes as the recipe's note", async () => {
    callable.mockResolvedValue({
      data: {
        recipeJSON: JSON.stringify({ ...COOKPILOT_RESULT.data.recipe, notes: "Best eaten the same day." }),
      },
    });

    const [recipe] = await parseImages(["data:image/jpeg;base64,AAAA"]);

    expect(recipe.note).toBe("Best eaten the same day.");
  });
});

// The queue already adds every recipe a photo holds (to a cookbook or for Pro),
// and CookPilot already reads them all when asked. Nothing asked: a photo of
// three recipes always came back as one.
describe("parseImages — a photo with several recipes", () => {
  afterEach(() => callable.mockReset());

  it("asks for every recipe, and returns each with its own notes", async () => {
    const base = COOKPILOT_RESULT.data.recipe;
    const recipes = [
      { ...base, title: "Lemon bars", notes: "Chill overnight." },
      { ...base, title: "Shortbread" },
      { ...base, title: "Fudge", notes: "Use a buttered pan." },
    ];
    callable.mockResolvedValue({
      data: { recipeJSON: JSON.stringify(recipes[0]), recipesJSON: JSON.stringify(recipes) },
    });

    const result = await parseImages(["data:image/jpeg;base64,AAAA"]);

    expect(callable).toHaveBeenCalledWith(expect.objectContaining({ multiRecipe: true }));
    expect(result.map((recipe) => recipe.title)).toEqual(["Lemon bars", "Shortbread", "Fudge"]);
    expect(result.map((recipe) => recipe.note)).toEqual(["Chill overnight.", undefined, "Use a buttered pan."]);
  });
});

describe("parseImages at the hourly photo limit", () => {
  const RESETS_AT = new Date(2026, 8, 23, 15, 42).getTime();
  const RESET_TIME = new Date(RESETS_AT).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

  function limitError(details?: Record<string, unknown>, limit = 5) {
    return Object.assign(new Error(`Image parsing limit of ${limit} per hour reached. Please try again later.`), {
      code: "functions/resource-exhausted",
      details,
    });
  }

  afterEach(() => callable.mockReset());

  it("tells a free account how many it used, when they come back, and what Pro gives", async () => {
    callable.mockRejectedValue(
      limitError({ reason: "image_hourly_limit", limit: 5, resetsAtMs: RESETS_AT, pro: false }),
    );

    const failure = await parseImages(["data:image/jpeg;base64,AAAA"]).catch((err: unknown) => err);

    expect(failure).toBeInstanceOf(ImportError);
    expect((failure as ImportError).code).toBe("rate_limited");
    expect((failure as ImportError).message).toBe(
      `You've already done 5 image imports this hour. You can import more at ${RESET_TIME}, or upgrade to Pro for 50 image imports an hour.`,
    );
  });

  // Pro and Studio's monthly fair use is a different limit with the same
  // code. scripts/pricing-report.mjs counts it by this reason on the failure
  // event, so it must not read as the hourly limit.
  it("tags photo fair use apart from the hourly limit", async () => {
    callable.mockRejectedValue(
      limitError({ reason: "image_fair_use_limit", limit: 20, resetsAtMs: RESETS_AT }, 20),
    );
    const fairUse = (await parseImages(["data:image/jpeg;base64,AAAA"]).catch((err: unknown) => err)) as ImportError;
    expect(fairUse.code).toBe("rate_limited");
    expect(fairUse.meta?.cookPilotReason).toBe("image_fair_use_limit");

    callable.mockRejectedValue(limitError({ reason: "image_hourly_limit", limit: 5, resetsAtMs: RESETS_AT, pro: false }));
    const hourly = (await parseImages(["data:image/jpeg;base64,AAAA"]).catch((err: unknown) => err)) as ImportError;
    expect(hourly.meta?.cookPilotReason).not.toBe("image_fair_use_limit");
  });

  it("does not pitch Pro to a Pro account", async () => {
    callable.mockRejectedValue(
      limitError({ reason: "image_hourly_limit", limit: 30, resetsAtMs: RESETS_AT, pro: true }, 30),
    );

    await expect(parseImages(["data:image/jpeg;base64,AAAA"])).rejects.toThrow(
      `You've already done 30 image imports this hour. You can import more images at ${RESET_TIME}.`,
    );
  });

  // A free cook building a cookbook was sent to buy Pro by this limit, and Pro
  // doesn't unlock a cookbook (2026-11-24). A book never needs Pro, so inside
  // one the limit says when photos come back and nothing else, whatever shape
  // the backend's error takes, and CookPilot is told the photos are for a book.
  it("never pitches Pro for photos going into a cookbook", async () => {
    const shapes = [
      limitError({ reason: "image_hourly_limit", limit: 10, resetsAtMs: RESETS_AT, pro: false }, 10),
      limitError(undefined, 10),
    ];
    for (const shape of shapes) {
      callable.mockReset();
      callable.mockRejectedValue(shape);
      const onCards = (await parseImages(["data:image/jpeg;base64,AAAA"]).catch((err: unknown) => err)) as ImportError;
      const inBook = (await parseImages(["data:image/jpeg;base64,AAAA"], { forCookbook: true }).catch(
        (err: unknown) => err,
      )) as ImportError;

      expect(onCards.offersPro).toBe(true);
      expect(inBook).toBeInstanceOf(ImportError);
      expect(inBook.code).toBe("rate_limited");
      expect(inBook.offersPro).toBe(false);
      expect(inBook.message).not.toMatch(/\bPro\b/);
      expect(callable).toHaveBeenLastCalledWith(expect.objectContaining({ forCookbook: true }));
    }
  });

  it("still names the number when the backend sends no details", async () => {
    callable.mockRejectedValue(limitError(undefined));

    await expect(parseImages(["data:image/jpeg;base64,AAAA"])).rejects.toThrow(
      "You've already done 5 image imports this hour. You can import more within the hour, or upgrade to Pro for 50 image imports an hour.",
    );
  });
});

describe("parseImages when the failure isn't the photos' fault", () => {
  // What the Firebase SDK actually throws for each, read from its source: a
  // fetch that never got an answer is code `internal` with the lowercase
  // message "internal"; a function that crashed answers {status: "INTERNAL"},
  // which arrives uppercase. Every one of these used to land in
  // backend_unavailable with the "make sure the title is visible" copy, and
  // the raw error was thrown away, so PostHog couldn't tell them apart.
  const cases: Array<[string, Error, string]> = [
    ["the connection dropped", Object.assign(new Error("internal"), { code: "functions/internal" }), "network"],
    ["the function crashed", Object.assign(new Error("INTERNAL"), { code: "functions/internal" }), "backend_unavailable"],
    // The SDK's real wording since it began appending the HTTP status
    // (`${description} [${httpStatus}]`, @firebase/functions 0.14): a dropped
    // connection is "internal [0]". Until 2026-12-14 only the bare word was
    // recognised, so a phone that lost the answer to a photo import was told
    // "Something went wrong on our end", got no second try, and counted as our
    // outage (three on 2026-12-14, all of which CookPilot had read fine).
    ["the connection dropped, as the SDK words it", Object.assign(new Error("internal [0]"), { code: "functions/internal" }), "network"],
    ["the function crashed, as the SDK words it", Object.assign(new Error("INTERNAL [500]"), { code: "functions/internal" }), "backend_unavailable"],
    [
      "App Check refused us",
      Object.assign(new Error("Unauthenticated"), { code: "functions/unauthenticated" }),
      "backend_unavailable",
    ],
  ];

  afterEach(() => callable.mockReset());

  it.each(cases)("%s: own bucket, no blame on the photos, raw error kept", async (_, raw, category) => {
    callable.mockRejectedValue(raw);

    const failure = (await parseImages(["data:image/jpeg;base64,AAAA"]).catch((err: unknown) => err)) as ImportError;

    expect(failure).toBeInstanceOf(ImportError);
    expect(failure.code).toBe(category);
    expect(failure.message).not.toMatch(/visible|in focus|link/i);
    // The status the SDK appends is left out of the detail (PR 553).
    expect(failure.meta?.errorDetail).toContain(raw.message.replace(/ \[\d+\]$/, ""));
  });
});

describe("a dropped connection when the cook's own connection is fine", () => {
  // 2026-10-22, 21:23 to 22:26 UTC: Google turned away every request to
  // CookPilot's functions in 0s, preflights included. A failed preflight
  // reaches the page exactly as no signal does, so the cook was told to check
  // their signal, pressed again, and was told the same thing. Whether our own
  // site still answers is the difference: it does when the fault is ours.
  const dropped = () => Object.assign(new Error("internal"), { code: "functions/internal" });
  const imports: Array<[string, () => Promise<unknown>]> = [
    ["pasted text", () => parseText("Ingredients\n2 cups flour\nInstructions\nBake it.")],
    ["photos", () => parseImages(["data:image/jpeg;base64,AAAA"])],
  ];

  it.each(imports)("%s: blames our side only when our own site still answers", async (_, run) => {
    for (const [siteAnswers, expected] of [
      [true, "backend_unavailable"],
      [false, "network"],
    ] as const) {
      callable.mockReset();
      callable.mockRejectedValue(dropped());
      vi.stubGlobal(
        "fetch",
        vi.fn(async () => {
          if (!siteAnswers) throw new TypeError("Failed to fetch");
          return { ok: true, status: 200 };
        }),
      );

      const failure = (await run().catch((err: unknown) => err)) as ImportError;

      expect(failure).toBeInstanceOf(ImportError);
      expect(failure.code).toBe(expected);
      expect(failure.meta?.errorDetail).toContain("internal");
    }
  }, 10_000);
});

describe("a connection that lets our site through but blocks Google", () => {
  // 2026-12-21: a visitor on a VPN in Frankfurt tried photo and text imports
  // for eight hours. Not one request reached Google, our site loaded fine, and
  // every failure said "Something went wrong on our end", so they kept trying.
  // Our site answering is only our fault when Google answers too.
  const dropped = () => Object.assign(new Error("internal [0]"), { code: "functions/internal" });
  const imports: Array<[string, () => Promise<unknown>]> = [
    ["pasted text", () => parseText("Ingredients\n2 cups flour\nInstructions\nBake it.")],
    ["photos", () => parseImages(["data:image/jpeg;base64,AAAA"])],
  ];

  afterEach(() => resetConnectionBlockForTests());

  it.each(imports)("%s: tells the cook their connection is the cause only when Google doesn't answer", async (_, run) => {
    for (const [googleAnswers, expectedCode, expectedCopy] of [
      [false, "network", CONNECTION_BLOCKED_COPY],
      [true, "backend_unavailable", OUR_SIDE_FAILURE_COPY],
    ] as const) {
      resetConnectionBlockForTests();
      callable.mockReset();
      callable.mockRejectedValue(dropped());
      vi.stubGlobal(
        "fetch",
        vi.fn(async (url: string) => {
          if (String(url).includes("googleapis.com") && !googleAnswers) throw new TypeError("Failed to fetch");
          return { ok: true, status: 200 };
        }),
      );

      const failure = (await run().catch((err: unknown) => err)) as ImportError;

      expect(failure).toBeInstanceOf(ImportError);
      expect(failure.code).toBe(expectedCode);
      expect(failure.message).toBe(expectedCopy);
      expect(connectionBlocksGoogle()).toBe(!googleAnswers);
    }
  }, 10_000);
});

describe("a refusal because this browser couldn't pass App Check", () => {
  // 2026-10-22, 12:20 UTC: a cook's browser got no App Check token (reCAPTCHA
  // failed on their connection), so the SDK sent every call without one and
  // CookPilot answered 401. They read "Something went wrong on our end", and
  // only got through two minutes later from another IP. That message is only
  // honest for a refusal App Check can't explain.
  const refused = () => Object.assign(new Error("Unauthenticated"), { code: "functions/unauthenticated" });
  const imports: Array<[string, () => Promise<unknown>]> = [
    ["pasted text", () => parseText("Ingredients\n2 cups flour\nInstructions\nBake it.")],
    ["photos", () => parseImages(["data:image/jpeg;base64,AAAA"])],
  ];

  it.each(imports)("%s: its own bucket only when App Check can't get a token", async (_, run) => {
    for (const [tokenFails, expected] of [
      [true, "security_check"],
      [false, "backend_unavailable"],
    ] as const) {
      callable.mockReset();
      callable.mockRejectedValue(refused());
      appCheckToken.mockReset();
      if (tokenFails) appCheckToken.mockRejectedValue(Object.assign(new Error("throttled"), { code: "appCheck/throttled" }));
      else appCheckToken.mockResolvedValue({ token: "valid" });

      const failure = (await run().catch((err: unknown) => err)) as ImportError;

      expect(failure).toBeInstanceOf(ImportError);
      expect(failure.code).toBe(expected);
      expect(failure.meta?.errorDetail).toContain("Unauthenticated");
    }
  });
});

// 2026-12-13 22:48 ET: the OpenAI credits ran out. Every import that needed the
// AI failed upstream, and cooks were told to try fewer photos or that there was
// no recipe, though nothing they sent was wrong. A billing or availability
// failure upstream is our outage, on every import path and in every wording it
// has arrived in: the provider's own quota sentence, and CookPilot's
// ai-unavailable answer (PR 18).
describe("an upstream billing or AI availability failure", () => {
  const imports: Array<[string, () => Promise<unknown>]> = [
    ["a link", () => parseUrlAll("example-blog.org/stew")],
    ["pasted text", () => parseText("Ingredients\n2 cups flour\nInstructions\nBake it.")],
    ["photos", () => parseImages(["data:image/jpeg;base64,AAAA"])],
    ["a PDF", () => parseImages(["data:image/jpeg;base64,AAAA"], { fromPdf: true })],
  ];
  const outages: Array<[string, Error]> = [
    [
      "OpenAI out of credit, as resource-exhausted",
      Object.assign(new Error("429 You exceeded your current quota, please check your plan and billing details."), {
        code: "functions/resource-exhausted",
      }),
    ],
    [
      "OpenAI out of credit, as internal",
      Object.assign(new Error("Error: 429 insufficient_quota"), { code: "functions/internal" }),
    ],
    [
      "OpenAI billing limit",
      Object.assign(new Error("Billing hard limit has been reached"), { code: "functions/unavailable" }),
    ],
    [
      "CookPilot ai-unavailable",
      Object.assign(new Error("Our recipe reader isn't responding right now, so we couldn't finish reading this."), {
        code: "functions/unavailable",
        details: { reason: "ai-unavailable", category: "backend_unavailable", final: false },
      }),
    ],
  ];

  it("is reported as our outage, never as the cook's input", async () => {
    for (const [path, run] of imports) {
      for (const [what, raw] of outages) {
        // A link goes to the route first; with the route unreachable the
        // callable is the one that answers.
        vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
        callable.mockReset();
        callable.mockRejectedValue(raw);

        const failure = (await run().catch((err: unknown) => err)) as ImportError;

        expect(failure, `${path}: ${what}`).toBeInstanceOf(ImportError);
        expect(failure.code, `${path}: ${what}`).toBe("backend_unavailable");
      }
    }
  });
});
