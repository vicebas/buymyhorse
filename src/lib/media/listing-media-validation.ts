import { UPLOAD_LIMITS } from "@/lib/uploads/limits";

export type DetectedListingMedia = {
  type: "IMAGE" | "VIDEO";
  mimeType: "image/jpeg" | "image/png" | "image/webp" | "video/mp4" | "video/quicktime" | "video/webm";
  extension: ".jpg" | ".png" | ".webp" | ".mp4" | ".mov" | ".webm";
};

export function detectListingMedia(bytes: Uint8Array): DetectedListingMedia | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { type: "IMAGE", mimeType: "image/jpeg", extension: ".jpg" };
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 &&
    bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a
  ) {
    return { type: "IMAGE", mimeType: "image/png", extension: ".png" };
  }

  const ascii = (start: number, length: number) =>
    String.fromCharCode(...bytes.slice(start, start + length));

  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    return { type: "IMAGE", mimeType: "image/webp", extension: ".webp" };
  }

  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { type: "VIDEO", mimeType: "video/webm", extension: ".webm" };
  }

  if (bytes.length >= 12 && ascii(4, 4) === "ftyp") {
    const brand = ascii(8, 4);
    if (brand === "qt  ") {
      return { type: "VIDEO", mimeType: "video/quicktime", extension: ".mov" };
    }
    return { type: "VIDEO", mimeType: "video/mp4", extension: ".mp4" };
  }

  return null;
}

export function validateDetectedListingMedia(media: DetectedListingMedia, size: number) {
  if (!Number.isFinite(size) || size <= 0) return "Media files cannot be empty.";
  const maximum = media.type === "IMAGE"
    ? UPLOAD_LIMITS.listingMedia.photoMaxBytes
    : UPLOAD_LIMITS.listingMedia.videoMaxBytes;
  if (size > maximum) {
    return media.type === "IMAGE"
      ? "Listing photos must be 10 MB or smaller."
      : "Listing videos must be 250 MB or smaller.";
  }
  return null;
}

export function getConservativeMediaSize(type: "IMAGE" | "VIDEO", storedSize: number | null) {
  if (storedSize !== null) return storedSize;
  return type === "IMAGE"
    ? UPLOAD_LIMITS.listingMedia.photoMaxBytes
    : UPLOAD_LIMITS.listingMedia.videoMaxBytes;
}

export function calculateListingMediaBytes(
  media: Array<{ type: "IMAGE" | "VIDEO"; fileSizeBytes: number | null }>,
  primary: { representedByMedia: boolean; fileSizeBytes: number | null } | null,
) {
  const mediaBytes = media.reduce(
    (total, item) => total + getConservativeMediaSize(item.type, item.fileSizeBytes),
    0,
  );
  return mediaBytes + (primary && !primary.representedByMedia
    ? getConservativeMediaSize("IMAGE", primary.fileSizeBytes)
    : 0);
}
