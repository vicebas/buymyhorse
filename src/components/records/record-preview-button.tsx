"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import Image from "next/image";

type PreviewData = {
  title: string;
  fileName: string;
  mimeType: string | null;
  fileSizeBytes: number | null;
  previewKind: "PDF" | "IMAGE" | "VIDEO" | "UNSUPPORTED";
  url: string | null;
};

export default function RecordPreviewButton({ endpoint }: { endpoint: string }) {
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const canvasRef = useRef<HTMLCanvasElement>(null);

  async function openPreview() {
    setLoading(true);
    setError("");
    const response = await fetch(endpoint, { cache: "no-store" });
    const data = await response.json();
    setLoading(false);
    if (!response.ok) return setError(data.error || "Preview unavailable.");
    setPreview(data);
    if (data.previewKind === "PDF" && data.url) {
      requestAnimationFrame(() => { void (async () => {
        try {
          const pdfResponse = await fetch(data.url, { cache: "no-store" });
          if (!pdfResponse.ok) throw new Error("PDF request failed.");
          const pdfBytes = new Uint8Array(await pdfResponse.arrayBuffer());
          const pdfjs = await import("pdfjs-dist");
          pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
          const pdf = await pdfjs.getDocument({ data: pdfBytes }).promise;
          const page = await pdf.getPage(1);
          const viewport = page.getViewport({ scale: 1.4 });
          const canvas = canvasRef.current;
          if (!canvas) return;
          canvas.width = viewport.width; canvas.height = viewport.height;
          await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
        } catch { setError("PDF preview could not be rendered."); }
      })(); });
    }
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={openPreview} disabled={loading}>{loading ? "Opening..." : "Preview"}</Button>
      {error ? <p className="text-sm text-destructive">{error}</p> : null}
      {preview ? (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setPreview(null)}>
          <div className="max-h-[92vh] w-full max-w-5xl overflow-auto rounded-2xl bg-[color:var(--background-elevated)] p-5" onClick={(event) => event.stopPropagation()}>
            <div className="mb-4 flex items-start justify-between gap-4"><div><h2 className="text-xl font-bold">{preview.title}</h2><p className="text-sm text-[color:var(--foreground-soft)]">{preview.fileName}</p></div><Button type="button" variant="outline" onClick={() => setPreview(null)}>Close</Button></div>
            {preview.previewKind === "IMAGE" && preview.url ? <Image src={preview.url} alt={preview.title} width={1200} height={900} unoptimized className="mx-auto max-h-[70vh] max-w-full object-contain" /> : null}
            {preview.previewKind === "VIDEO" && preview.url ? <video src={preview.url} controls controlsList="nodownload" playsInline className="mx-auto max-h-[70vh] max-w-full" /> : null}
            {preview.previewKind === "PDF" ? <canvas ref={canvasRef} className="mx-auto max-w-full" /> : null}
            {preview.previewKind === "UNSUPPORTED" ? <div className="rounded-xl border border-dashed p-8 text-center"><p className="font-semibold">Preview unavailable</p><p className="mt-2 text-sm text-[color:var(--foreground-soft)]">{preview.mimeType || "Unknown type"} · {preview.fileSizeBytes ?? 0} bytes</p></div> : null}
            {error ? <p role="alert" className="my-4 rounded-xl border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive">{error}</p> : null}
            <p className="mt-4 text-xs text-[color:var(--foreground-soft)]">Download controls are hidden, but browser preview is not DRM and cannot prevent screenshots, browser tools, or technically capable users from saving accessible content.</p>
          </div>
        </div>
      ) : null}
    </>
  );
}
