import { describe, expect, it } from "vitest";
import { detectMessageAttachment, detectPrivateFile } from "@/lib/uploads/private-media";

describe("private file signature detection", () => {
  it("detects supported record previews", () => {
    expect(detectPrivateFile(new TextEncoder().encode("%PDF-1.7"))?.previewKind).toBe("PDF");
    expect(detectPrivateFile(Uint8Array.from([0xff, 0xd8, 0xff, 0x00]))?.mimeType).toBe("image/jpeg");
    expect(detectPrivateFile(new TextEncoder().encode("xxxxftypisom"))?.mimeType).toBe("video/mp4");
  });

  it("keeps unknown records non-previewable and rejects them as messages", () => {
    const unknown = Uint8Array.from([0x50, 0x4b, 0x03, 0x04]);
    expect(detectPrivateFile(unknown)?.previewKind).toBe("UNSUPPORTED");
    expect(detectMessageAttachment(unknown)).toBeNull();
    expect(detectPrivateFile(new TextEncoder().encode("generic document bytes"))).toBeNull();
  });

  it("accepts only images and videos as message attachments", () => {
    expect(detectMessageAttachment(new TextEncoder().encode("%PDF-1.7"))).toBeNull();
    expect(detectMessageAttachment(new TextEncoder().encode("RIFFxxxxWEBP"))?.type).toBe("IMAGE");
    expect(detectMessageAttachment(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]))?.type).toBe("VIDEO");
  });
});
