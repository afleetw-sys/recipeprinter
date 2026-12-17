import { afterEach, describe, expect, it, vi } from "vitest";

// 2026-12-17: five of a cook's photos were refused by Storage on every export
// while her phone could still read and show them. Storage's rule
// (storage.rules `validImage`) takes an image/* type under 12 MB, and the
// upload sent a photo as it was whenever re-encoding it at full size failed:
// a large phone original stayed over the limit, and bytes typed
// application/octet-stream failed the type check. Every readable photo must
// reach Storage in a form the rule accepts.

const RULE_MAX_BYTES = 12 * 1024 * 1024;
const uploaded: { size: number; contentType: string }[] = [];

vi.mock("firebase/storage", () => ({
  ref: () => ({}),
  // Storage's rule, as production applies it.
  uploadBytes: async (_ref: unknown, blob: Blob, meta: { contentType: string }) => {
    if (blob.size >= RULE_MAX_BYTES || !/^image\//.test(meta.contentType)) {
      throw Object.assign(new Error("denied"), { code: "storage/unauthorized" });
    }
    uploaded.push({ size: blob.size, contentType: meta.contentType });
  },
  getDownloadURL: async () => "https://storage.example/photo.jpg",
}));
vi.mock("@/lib/firebase/storage", () => ({ getFirebaseStorage: () => ({}) }));
vi.mock("@/lib/firebase/client", () => ({
  firebaseConfigured: () => true,
  getFirebaseAuth: () => ({ currentUser: { uid: "u1", isAnonymous: false } }),
}));
// A phone that cannot decode a huge photo at full print size (memory), but
// can at a smaller one. jsdom has no canvas, so the encoders are stood in for.
vi.mock("@/lib/coverPhoto", () => ({
  fileToCoverBlob: async (blob: Blob) => blob,
  normalizePhotoBlob: async (blob: Blob) => blob,
  encodePreviewJpeg: async () => {
    throw new Error("no canvas");
  },
  encodePhotoJpeg: async (_blob: Blob, max: number) => {
    if (max > 2048) throw new Error("decode failed");
    return new Blob([new Uint8Array(900_000)], { type: "image/jpeg" });
  },
}));

afterEach(() => {
  vi.unstubAllGlobals();
  uploaded.length = 0;
});

const JPEG_START = [0xff, 0xd8, 0xff, 0xe0];
function jpegBytes(size: number, type: string): Blob {
  const bytes = new Uint8Array(size);
  bytes.set(JPEG_START);
  return new Blob([bytes], { type });
}

describe("a readable photo Storage would refuse as it is", () => {
  it.each([
    ["a large original the phone could not shrink at full size", jpegBytes(13 * 1024 * 1024, "image/jpeg")],
    ["bytes typed application/octet-stream", jpegBytes(40_000, "application/octet-stream")],
    ["a large original with no image type", jpegBytes(13 * 1024 * 1024, "application/octet-stream")],
  ])("uploads: %s", async (_name, blob) => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(blob)));
    const { materializeDataUrl } = await import("@/lib/photoStorage");
    await expect(materializeDataUrl("blob:https://www.recipeprinter.com/photo")).resolves.toBe(
      "https://storage.example/photo.jpg",
    );
    expect(uploaded).toHaveLength(1);
    expect(uploaded[0]!.contentType).toMatch(/^image\//);
    expect(uploaded[0]!.size).toBeLessThan(RULE_MAX_BYTES);
  });
});
