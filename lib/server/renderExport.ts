import { NextResponse } from "next/server";
import type { ExportPayload } from "@/types/export";

/**
 * One call to the PDF/picture renderer (CookPilot `pdf` codebase), answered as
 * the route's response: `{downloadUrl, fileName}` or a JSON error the browser
 * shows. Shared by `/api/card-export` and `/api/gift-card` so the timeouts,
 * the dev hint and the "renderer too old for pictures" check live once.
 */

const RENDERER_TIMEOUT_MS = 100_000;

export function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

export function rendererConfig(): { endpoint: string; secret: string } | null {
  const endpoint = process.env.RECIPEPRINTER_PDF_URL?.trim();
  const secret = process.env.RECIPEPRINTER_PDF_AUTH?.trim();
  return endpoint && secret ? { endpoint, secret } : null;
}

export async function renderExport({
  payload,
  requestId,
  logPrefix,
  config,
}: {
  payload: ExportPayload & { fileName: string };
  requestId: string;
  logPrefix: string;
  config: { endpoint: string; secret: string };
}): Promise<NextResponse> {
  const { endpoint, secret } = config;
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: secret,
        "x-recipeprinter-request-id": requestId,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(RENDERER_TIMEOUT_MS),
    });
  } catch (error) {
    if (error instanceof Error && error.name === "TimeoutError") {
      console.warn(`${logPrefix}: renderer timed out requestId=${requestId} ms=${Date.now() - startedAt}`);
      return jsonError("That took too long to make. Try again in a moment.", 504);
    }
    console.warn(`${logPrefix}: renderer unreachable requestId=${requestId}`, error);
    const devDetail =
      process.env.NODE_ENV === "development"
        ? ` (dev: nothing answered at ${endpoint}. Run \`npm run pdf:dev\` in a second terminal.)`
        : "";
    return jsonError(`The download couldn't be made.${devDetail}`, 502);
  }

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    console.warn(
      `${logPrefix}: renderer failed requestId=${requestId} status=${response.status} body=${detail.slice(0, 2000)}`,
    );
    if (response.status === 422) {
      return jsonError("A photo couldn't be loaded, so we stopped. Check your connection and try again.", 502);
    }
    const devDetail = process.env.NODE_ENV === "development" && detail ? ` (dev: ${detail})` : "";
    return jsonError(`The download couldn't be made.${devDetail}`, 502);
  }

  const rendered = (await response.json().catch(() => null)) as
    | { downloadUrl?: unknown; fileName?: unknown }
    | null;
  if (typeof rendered?.downloadUrl !== "string" || !rendered.downloadUrl) {
    console.warn(`${logPrefix}: renderer returned an invalid success requestId=${requestId}`);
    return jsonError("The download couldn't be made. Try again in a moment.", 502);
  }
  // A renderer from before pictures existed ignores `output` and answers with
  // a PDF, and names no file. Refuse it rather than hand over a PDF called .png.
  if (payload.output !== "pdf" && typeof rendered.fileName !== "string") {
    console.warn(`${logPrefix}: renderer does not make pictures yet requestId=${requestId}`);
    return jsonError("Picture downloads aren't available yet. Try PDF for now.", 503);
  }
  console.log(`${logPrefix}: rendered requestId=${requestId} output=${payload.output} ms=${Date.now() - startedAt}`);
  return NextResponse.json(
    {
      downloadUrl: rendered.downloadUrl,
      // Several pictures come back as one zip, which the renderer names.
      fileName: typeof rendered.fileName === "string" ? rendered.fileName : payload.fileName,
    },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
