// ─────────────────────────────────────────────────────────────────────────────
// Reading Paprika's HTML export.
//
// Paprika's Export offers two formats. The other one is the .paprikarecipes
// file (lib/paprikaImport.ts). This one is a folder:
//
//   My Recipes/
//     index.html                       a list of links
//     Recipes/<Recipe name>.html       one page per recipe
//     Recipes/Images/<uid>/<photo>     the photos those pages show
//
// Each page is Paprika's own fixed template (recipe-content.html in the Mac
// app), marked up with schema.org microdata, so this is a format reader like
// the .paprikarecipes one, not a web page parser: it reads the fields back into
// the record a .paprikarecipes file holds and hands that to the same mapping,
// so a recipe prints the same whichever format it came in.
//
// It reads with the browser's DOMParser, so it runs in the page and nothing is
// uploaded, the same promise the .paprikarecipes reader makes.
// ─────────────────────────────────────────────────────────────────────────────

import {
  MAX_ENTRIES,
  MAX_ENTRY_BYTES,
  MAX_TOTAL_BYTES,
  PaprikaImportError,
  TOO_BIG,
  isHtmlPath,
  toEntry,
  type PaprikaEntry,
  type PaprikaLibrary,
} from "@/lib/paprikaImport";

const NO_RECIPES_IN_FOLDER =
  "We didn't find any Paprika recipes in that folder. Pick the folder Paprika's HTML export made, the one with index.html in it.";

/** One file from the export, by its path inside it. */
export interface PaprikaExportFile {
  path: string;
  blob: Blob;
}

/** Paths compared the same way however the OS spelled them: macOS hands back
    decomposed accents ("Crêpes"), a page's markup has them composed. */
function normalPath(path: string): string {
  return path.normalize("NFC").replace(/\\/g, "/").replace(/^\.\//, "");
}

function dirOf(path: string): string {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash + 1);
}

/** `Images/…/photo.jpg` from a page in `My Recipes/Recipes/`, as a path in the
    export. */
function resolvePath(fromPage: string, src: string): string {
  let decoded = src;
  try {
    decoded = decodeURIComponent(src);
  } catch {
    // A stray % is part of the name, not an escape.
  }
  const parts = (dirOf(fromPage) + decoded).split("/");
  const out: string[] = [];
  for (const part of parts) {
    if (part === "..") out.pop();
    else if (part !== "." && part !== "") out.push(part);
  }
  return normalPath(out.join("/"));
}

const IMAGE_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  heic: "image/heic",
};

/* ── Rich text back into Paprika's own text ───────────────────────────────────
   Paprika renders its Markdown-ish fields into the page. Reading them back
   gives the text a .paprikarecipes file stores, so lib/paprikaImport.ts reads
   headings, steps and formatting the same way for both. */

const BLOCKS = new Set(["P", "DIV", "LI", "OL", "UL", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "TR"]);

/**
 * A field's element → its text, a line per paragraph or line break.
 *
 * `marked` keeps bold and italic as the `**`/`*` the card prints. Not for
 * ingredients: Paprika bolds every quantity there on its own, and "**2** cups"
 * would print as typed.
 */
function fieldText(element: Element | null, { marked, paragraphs }: { marked: boolean; paragraphs: boolean }): string {
  if (!element) return "";
  const lines: string[] = [];
  let line = "";
  const flush = (gap: boolean) => {
    const text = line.replace(/[ \t\u00a0]+/g, " ").trim();
    // Paprika bolds a "Sauce:" heading line on its own when it renders one.
    // The stored text has no bold there, so neither does this, and the line
    // still starts a section.
    const heading = /^\*\*([^*]+:)\*\*$/.exec(text)?.[1]?.trim();
    if (heading || text) lines.push(heading ?? text);
    // A blank line between paragraphs, which is how the text was stored.
    if (gap && paragraphs && lines.length > 0 && lines[lines.length - 1] !== "") lines.push("");
    line = "";
  };
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      line += (node.textContent ?? "").replace(/\s+/g, " ");
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (tag === "BR") {
      flush(false);
      return;
    }
    if (tag === "IMG" || tag === "SCRIPT" || tag === "STYLE") return;
    if (BLOCKS.has(tag)) {
      flush(false);
      // Paprika's own headings (its Heading button) come back as the "# "
      // lib/paprikaImport.ts reads as a section.
      if (/^H[1-6]$/.test(tag)) line += "# ";
      el.childNodes.forEach(walk);
      flush(tag === "P");
      return;
    }
    const mark = marked ? (tag === "STRONG" || tag === "B" ? "**" : tag === "EM" || tag === "I" ? "*" : "") : "";
    const inner = (() => {
      const saved = line;
      line = "";
      el.childNodes.forEach(walk);
      const text = line;
      line = saved;
      return text;
    })();
    line += mark && inner.trim() ? `${mark}${inner.trim()}${mark}` : inner;
  };
  element.childNodes.forEach(walk);
  flush(false);
  while (lines[lines.length - 1] === "") lines.pop();
  return lines.join("\n");
}

function textOf(root: Element, selector: string): string | undefined {
  const text = root.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim();
  return text || undefined;
}

/** The field's box from the template, or failing that its microdata. */
function fieldElement(root: Element, box: string, itemprop: string): Element | null {
  return root.querySelector(box) ?? root.querySelector(`[itemprop="${itemprop}"]`);
}

/**
 * One recipe on a page → the record a .paprikarecipes file would hold, and
 * where its photo is.
 */
function recordFrom(recipe: Element): { record: Record<string, unknown>; photoSrc?: string } {
  const image = recipe.querySelector('img[itemprop="image"]');
  const photoSrc = image?.getAttribute("src") ?? undefined;
  // The photo's folder is the recipe's own Paprika uid, so a recipe brought in
  // from both formats is still one recipe in the queue. Only photographed
  // recipes have one; the rest get the same content-based id either way.
  const uid = photoSrc ? /(?:^|\/)Images\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\//i.exec(photoSrc)?.[1] : undefined;
  const imageLink = image?.parentElement?.tagName.toUpperCase() === "A" ? image.parentElement.getAttribute("href") : null;

  const categories = textOf(recipe, '[itemprop="recipeCategory"]')
    ?.split(/\s*,\s*/)
    .filter(Boolean);

  // The ingredients box holds one line per ingredient. Its microdata is on
  // each line, so the box comes first: it keeps a heading Paprika rendered
  // between the lines.
  const ingredientsBox =
    recipe.querySelector(".ingredients") ??
    (recipe.querySelector('[itemprop="recipeIngredient"]')?.parentElement ?? null);

  return {
    photoSrc,
    record: {
      uid,
      name: textOf(recipe, '[itemprop="name"]'),
      categories,
      prep_time: textOf(recipe, '[itemprop="prepTime"]'),
      cook_time: textOf(recipe, '[itemprop="cookTime"]'),
      total_time: textOf(recipe, '[itemprop="totalTime"]'),
      servings: textOf(recipe, '[itemprop="recipeYield"]'),
      source: textOf(recipe, '[itemprop="author"]'),
      source_url: recipe.querySelector('a[itemprop="url"]')?.getAttribute("href") ?? undefined,
      image_url: imageLink && /^https?:/i.test(imageLink) ? imageLink : undefined,
      ingredients: fieldText(ingredientsBox, { marked: false, paragraphs: false }),
      directions: fieldText(fieldElement(recipe, ".directions", "recipeInstructions"), { marked: true, paragraphs: false }),
      description: fieldText(fieldElement(recipe, ".description", "description"), { marked: true, paragraphs: true }),
      notes: fieldText(fieldElement(recipe, ".notes", "comment"), { marked: true, paragraphs: true }),
    },
  };
}

/** The export's folder name, for the library's label: "My Recipes". */
function exportName(files: PaprikaExportFile[], fallback: string): string {
  const first = files.find((file) => file.path.includes("/"))?.path;
  const top = first ? normalPath(first).split("/")[0] : "";
  return top && !isHtmlPath(top) ? top : fallback;
}

/**
 * Reads an HTML export's files into a library.
 *
 * `files` is everything in the folder (or zip) with its path inside it. Pages
 * that hold no recipe, such as index.html, are skipped without a word.
 */
export async function readPaprikaHtmlExport(files: PaprikaExportFile[], fallbackName: string): Promise<PaprikaLibrary> {
  const byPath = new Map(files.map((file) => [normalPath(file.path), file.blob]));
  const pages = Array.from(byPath.keys()).filter(isHtmlPath);
  if (pages.length > MAX_ENTRIES) throw new PaprikaImportError(TOO_BIG, "too_large");
  const total = files.reduce((sum, file) => sum + file.blob.size, 0);
  if (total > MAX_TOTAL_BYTES) throw new PaprikaImportError(TOO_BIG, "too_large");

  const parser = new DOMParser();
  const entries: PaprikaEntry[] = [];
  const seen = new Set<string>();
  let skipped = 0;

  // In name order, as Paprika's own index lists them.
  pages.sort((a, b) => a.localeCompare(b));
  for (const page of pages) {
    const blob = byPath.get(page)!;
    if (blob.size > MAX_ENTRY_BYTES) throw new PaprikaImportError(TOO_BIG, "too_large");
    const document = parser.parseFromString(await blob.text(), "text/html");
    const recipes = document.querySelectorAll('[itemtype*="schema.org/Recipe"]');
    for (const recipe of Array.from(recipes)) {
      const { record, photoSrc } = recordFrom(recipe);
      const photoPath = photoSrc && !/^[a-z]+:/i.test(photoSrc) ? resolvePath(page, photoSrc) : undefined;
      const photoFile = photoPath ? byPath.get(photoPath) : undefined;
      const extension = photoPath?.split(".").pop()?.toLowerCase() ?? "";
      const photo =
        photoFile && photoFile.size > 0
          ? new Blob([photoFile], { type: photoFile.type || IMAGE_TYPES[extension] || "image/jpeg" })
          : undefined;
      const entry = toEntry(record, photo);
      if (!entry || seen.has(entry.id)) {
        skipped += 1;
        continue;
      }
      seen.add(entry.id);
      entries.push(entry);
    }
  }

  if (entries.length === 0) throw new PaprikaImportError(NO_RECIPES_IN_FOLDER);
  return { fileName: exportName(files, fallbackName), entries, skipped };
}
