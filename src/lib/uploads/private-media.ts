export type PrivatePreviewKind = "IMAGE" | "VIDEO" | "PDF" | "UNSUPPORTED";

function ascii(bytes: Uint8Array, start: number, length: number) {
  return String.fromCharCode(...bytes.slice(start, start + length));
}

export function detectPrivateFile(bytes: Uint8Array): { mimeType: string; previewKind: PrivatePreviewKind } | null {
  if (bytes.length < 4) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { mimeType: "image/jpeg", previewKind: "IMAGE" };
  if (bytes.length >= 8 && bytes[0] === 0x89 && ascii(bytes, 1, 3) === "PNG") return { mimeType: "image/png", previewKind: "IMAGE" };
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") return { mimeType: "image/webp", previewKind: "IMAGE" };
  if (ascii(bytes, 0, 4) === "%PDF") return { mimeType: "application/pdf", previewKind: "PDF" };
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return { mimeType: "video/webm", previewKind: "VIDEO" };
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === "ftyp") return { mimeType: "video/mp4", previewKind: "VIDEO" };
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && [0x03, 0x05, 0x07].includes(bytes[2])) return { mimeType: "application/zip", previewKind: "UNSUPPORTED" };
  if (bytes.length >= 8 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) return { mimeType: "application/x-ole-storage", previewKind: "UNSUPPORTED" };
  return null;
}

export function detectMessageAttachment(bytes: Uint8Array) {
  const detected = detectPrivateFile(bytes);
  if (!detected || (detected.previewKind !== "IMAGE" && detected.previewKind !== "VIDEO")) return null;
  return {
    mimeType: detected.mimeType,
    type: detected.previewKind,
  } as const;
}
