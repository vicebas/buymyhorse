import { fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import HorseListingMediaManager, { type ListingMediaItem } from "@/components/horses/horse-listing-media-manager";

function Harness() {
  const [items, setItems] = useState<ListingMediaItem[]>([]);
  return <HorseListingMediaManager items={items} setItems={setItems} />;
}

describe("HorseListingMediaManager", () => {
  beforeEach(() => {
    Object.defineProperty(URL, "createObjectURL", { configurable: true, value: vi.fn((file: File) => `blob:${file.name}`) });
    Object.defineProperty(URL, "revokeObjectURL", { configurable: true, value: vi.fn() });
  });

  it("queues a mixed selection and makes the first image primary", () => {
    const { container } = render(<Harness />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const image = new File([new Uint8Array([0xff])], "photo.jpg", { type: "image/jpeg" });
    const video = new File([new Uint8Array([0x00])], "clip.mp4", { type: "video/mp4" });
    fireEvent.change(input, { target: { files: [video, image] } });
    expect(screen.getByText("clip.mp4")).toBeInTheDocument();
    expect(screen.getByText("photo.jpg")).toBeInTheDocument();
    expect(screen.getByText("Primary")).toBeInTheDocument();
    expect(screen.getAllByText(/Queued/)).toHaveLength(2);
  });

  it("rejects unsupported files before they enter the queue", () => {
    const { container } = render(<Harness />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["x"], "notes.txt", { type: "text/plain" })] } });
    expect(screen.getByText(/not a supported image or video/)).toBeInTheDocument();
    expect(screen.getByText("No listing media yet.")).toBeInTheDocument();
  });
});
