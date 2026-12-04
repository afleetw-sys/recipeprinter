/**
 * A link to a PDF, pasted into the Link tab.
 *
 * The PDF reading (lib/pdfImport) runs in the browser, and the browser can't
 * fetch someone else's file, so `/api/pdf-link` fetches it from our server and
 * hands back the bytes. Two ways a link gets there (lib/queue `addUrl`):
 *
 * - Its address says it's a file: a path ending in .pdf, or a cloud-drive share
 *   (OneDrive, SharePoint, Google Drive or Docs, Dropbox). Those are never recipe
 *   pages, and the parser can't read them (a OneDrive link redirects to a viewer
 *   at the site's root, which it called "the site's home page"), so they skip it.
 * - CookPilot fetched it and said `pdf-not-supported`: a PDF behind an address
 *   that doesn't look like one.
 *
 * Only fetching lives here. Reading the PDF is lib/pdfImport, and reading the
 * recipe is CookPilot (CLAUDE.md, "The parser lives in CookPilot").
 */

/** The biggest PDF we read, chosen in the Photo tab or fetched from a link. */
export const MAX_PDF_FILE_BYTES = 50 * 1024 * 1024;

/** CookPilot's reason for a link that served a PDF. */
export const PDF_LINK_REASON = "pdf-not-supported";

function parse(raw: string): URL | null {
  try {
    return new URL(raw);
  } catch {
    return null;
  }
}

function hostOf(url: URL): string {
  return url.hostname.toLowerCase().replace(/^www\./, "");
}

const ONEDRIVE_HOSTS = new Set(["1drv.ms", "onedrive.live.com"]);

function isSharePoint(host: string): boolean {
  return host.endsWith(".sharepoint.com");
}

/** A Google Drive file's id, from `/file/d/<id>/…` or `open?id=<id>`. */
function driveFileId(url: URL): string | null {
  if (hostOf(url) !== "drive.google.com") return null;
  const path = url.pathname.match(/^\/file\/d\/([\w-]+)/);
  if (path) return path[1];
  if (url.pathname === "/open" || url.pathname === "/uc") return url.searchParams.get("id");
  return null;
}

/** A Google Doc's id: a recipe typed in Docs, which Docs will export as a PDF. */
function docsDocumentId(url: URL): string | null {
  if (hostOf(url) !== "docs.google.com") return null;
  return url.pathname.match(/^\/document\/d\/([\w-]+)/)?.[1] ?? null;
}

function isDropboxFile(url: URL): boolean {
  const host = hostOf(url);
  return (host === "dropbox.com" || host === "dl.dropboxusercontent.com") && /^\/(s|scl|sh)\//.test(url.pathname);
}

/** Whether the link's address alone says it's a PDF or a shared file, not a page. */
export function looksLikePdfLink(raw: string): boolean {
  const url = parse(raw);
  if (!url) return false;
  const host = hostOf(url);
  if (/\.pdf$/i.test(url.pathname)) return true;
  if (ONEDRIVE_HOSTS.has(host) || isSharePoint(host)) return true;
  return driveFileId(url) !== null || docsDocumentId(url) !== null || isDropboxFile(url);
}

function withParam(url: URL, name: string, value: string): URL {
  const next = new URL(url);
  next.searchParams.set(name, value);
  return next;
}

/** OneDrive's sharing-API id for a share link: `u!` and the link in unpadded base64url. */
function oneDriveShareId(link: string): string {
  const base64 = Buffer.from(link, "utf8").toString("base64");
  return `u!${base64.replace(/=+$/, "").replace(/\//g, "_").replace(/\+/g, "-")}`;
}

/**
 * The addresses to try for the file itself, best first. A share link opens a
 * viewer page, so each service's download form comes before the link as typed.
 * Server only (OneDrive's id uses Buffer).
 *
 * OneDrive is a best guess: the anonymous sharing API is the documented way and
 * Microsoft has been refusing it for some links since 2024, so `download=1` and
 * the link itself follow it. SharePoint links usually need the reader's
 * organisation sign-in, which no fetch of ours has.
 */
export function pdfDownloadCandidates(raw: string): URL[] {
  const url = parse(raw);
  if (!url) return [];
  const host = hostOf(url);

  const driveId = driveFileId(url);
  if (driveId) return [new URL(`https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`)];

  const docId = docsDocumentId(url);
  if (docId) return [new URL(`https://docs.google.com/document/d/${encodeURIComponent(docId)}/export?format=pdf`)];

  if (isDropboxFile(url)) return [withParam(url, "dl", "1")];

  if (ONEDRIVE_HOSTS.has(host)) {
    return [
      new URL(`https://api.onedrive.com/v1.0/shares/${oneDriveShareId(url.toString())}/root/content`),
      withParam(url, "download", "1"),
      url,
    ];
  }

  if (isSharePoint(host)) return [withParam(url, "download", "1"), url];

  return [url];
}
