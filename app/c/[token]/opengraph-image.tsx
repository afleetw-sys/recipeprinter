import { ImageResponse } from "next/og";
import { SITE_NAME } from "@/lib/seo";
import { OPENGRAPH_IMAGE_LOGO_BASE64 } from "@/app/opengraph-image-logo-base64";
import {
  OPENGRAPH_KARLA_EXTRABOLD_BASE64,
  OPENGRAPH_KARLA_REGULAR_BASE64,
} from "@/app/opengraph-image-karla-base64";
import { collectRecipesLive } from "@/lib/collectRecipesLive";
import { fetchCollectionLink } from "@/lib/collections.server";

/**
 * The preview a group chat shows for a collection link: the book's title,
 * who is collecting, and the cover photo if there is one. Same fonts, logo and
 * tokens as the site's card (app/opengraph-image.tsx, which explains the
 * base64 constants). The cover is only ever a Firebase Storage photo
 * (CookPilot's `normalizeCoverUrl`), never an arbitrary address.
 */

const logoUrl = `data:image/png;base64,${OPENGRAPH_IMAGE_LOGO_BASE64}`;

function fontData(base64: string): ArrayBuffer {
  const binary = Buffer.from(base64, "base64");
  return binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength) as ArrayBuffer;
}

const PAGE = "#f4f7f3";
const INK = "#22303a";
const MUTED = "#5f6f79";
const LINE = "#d9e0dc";

export const alt = "Add your recipe";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function CollectionOpengraphImage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const link = collectRecipesLive() ? await fetchCollectionLink(token).catch(() => null) : null;
  const title = link?.title ?? "A recipe collection";
  const who = link?.ownerName ? `${link.ownerName} is collecting recipes` : "Recipes are being collected";
  const cover = link?.coverUrl ?? null;
  const shortTitle = title.length > 60 ? `${title.slice(0, 57)}...` : title;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          gap: "48px",
          padding: "72px",
          background: PAGE,
          color: INK,
          fontFamily: "Karla",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl} alt="" width="46" height="46" style={{ objectFit: "contain" }} />
            <div style={{ display: "flex", fontSize: "29px", fontWeight: 800 }}>{SITE_NAME}</div>
          </div>
          <div style={{ display: "flex", marginTop: "48px", fontSize: "26px", color: MUTED }}>{who}</div>
          <div
            style={{
              display: "flex",
              marginTop: "14px",
              fontSize: cover ? "56px" : "68px",
              fontWeight: 800,
              lineHeight: 1.05,
              letterSpacing: "-0.03em",
            }}
          >
            {shortTitle}
          </div>
          <div
            style={{
              display: "flex",
              marginTop: "40px",
              alignSelf: "flex-start",
              padding: "14px 28px",
              borderRadius: "999px",
              background: INK,
              color: PAGE,
              fontSize: "26px",
              fontWeight: 800,
            }}
          >
            Add yours
          </div>
        </div>
        {cover ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={cover}
            alt=""
            width="420"
            height="486"
            style={{ objectFit: "cover", borderRadius: "24px", border: `2px solid ${LINE}` }}
          />
        ) : null}
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Karla", data: fontData(OPENGRAPH_KARLA_REGULAR_BASE64), weight: 400, style: "normal" },
        { name: "Karla", data: fontData(OPENGRAPH_KARLA_EXTRABOLD_BASE64), weight: 800, style: "normal" },
      ],
    },
  );
}
