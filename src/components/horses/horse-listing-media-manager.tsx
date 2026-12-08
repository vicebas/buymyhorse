"use client";

import type { ChangeEvent, Dispatch, DragEvent, SetStateAction } from "react";
import { useRef, useState } from "react";
import Image from "next/image";
import { ArrowLeft, ArrowRight, Film, ImagePlus, RefreshCw, Star, Trash2, UploadCloud } from "lucide-react";

import { Button } from "@/components/ui/button";
import { resolvePublicAssetUrl } from "@/lib/storage/public-assets";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";
import { cn } from "@/lib/utils";

export type ListingMediaItem = {
  id: string;
  source: "existing-primary" | "media" | "new";
  mediaId?: string;
  type: "IMAGE" | "VIDEO";
  file?: File;
  fileName: string;
  fileSizeBytes: number | null;
  previewUrl: string | null;
  posterUrl?: string | null;
  isPrimary: boolean;
  status: "ready" | "staged" | "queued" | "uploading" | "processing" | "failed";
  progress?: number;
  error?: string;
};

export type ExistingListingMedia = {
  id: string;
  type: "IMAGE" | "VIDEO";
  status: "PENDING_UPLOAD" | "PROCESSING" | "READY" | "FAILED";
  originalPath: string;
  processedPath: string | null;
  posterPath: string | null;
  fileName: string;
  fileSizeBytes: number | null;
};

export function createInitialListingMedia(
  primaryImage: string | null | undefined,
  primaryImageFileSizeBytes: number | null | undefined,
  media: ExistingListingMedia[],
) {
  const primaryMedia = media.find((item) => item.type === "IMAGE" && (item.processedPath === primaryImage || item.originalPath === primaryImage));
  const items: ListingMediaItem[] = [];
  if (primaryImage && !primaryMedia) {
    items.push({ id: "existing-primary", source: "existing-primary", type: "IMAGE", fileName: "Primary photo", fileSizeBytes: primaryImageFileSizeBytes ?? null, previewUrl: resolvePublicAssetUrl(primaryImage), isPrimary: true, status: "ready" });
  }
  items.push(...media.map((item) => ({
    id: `media-${item.id}`,
    source: "media" as const,
    mediaId: item.id,
    type: item.type,
    fileName: item.fileName,
    fileSizeBytes: item.fileSizeBytes,
    previewUrl: resolvePublicAssetUrl(item.processedPath || item.originalPath),
    posterUrl: resolvePublicAssetUrl(item.posterPath),
    isPrimary: item.id === primaryMedia?.id,
    status: item.status === "READY" ? "ready" as const : item.status === "FAILED" ? "failed" as const : item.status === "PROCESSING" ? "processing" as const : "staged" as const,
  })));
  return items;
}

export default function HorseListingMediaManager({ items, setItems, disabled = false }: {
  items: ListingMediaItem[];
  setItems: Dispatch<SetStateAction<ListingMediaItem[]>>;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState("");

  function selectFiles(fileList: FileList | null) {
    if (!fileList?.length) return;
    const files = Array.from(fileList);
    const additions: ListingMediaItem[] = [];
    for (const [index, file] of files.entries()) {
      const type = inferType(file);
      if (!type) { setError(`${file.name} is not a supported image or video.`); return; }
      const limit = type === "IMAGE" ? UPLOAD_LIMITS.listingMedia.photoMaxBytes : UPLOAD_LIMITS.listingMedia.videoMaxBytes;
      if (!file.size || file.size > limit) { setError(`${file.name} exceeds the ${type === "IMAGE" ? "10 MB image" : "250 MB video"} limit.`); return; }
      additions.push({ id: `new-${Date.now()}-${index}-${file.name}`, source: "new", type, file, fileName: file.name, fileSizeBytes: file.size, previewUrl: URL.createObjectURL(file), isPrimary: false, status: "queued", progress: 0 });
    }
    const imageCount = [...items, ...additions].filter((item) => item.type === "IMAGE").length;
    if (imageCount > UPLOAD_LIMITS.listingMedia.galleryPhotoMaxCount + 1) { additions.forEach(revokeItem); setError("A listing can have one primary photo and up to 20 gallery photos."); return; }
    const total = [...items, ...additions].reduce((sum, item) => sum + (item.fileSizeBytes ?? (item.type === "IMAGE" ? UPLOAD_LIMITS.listingMedia.photoMaxBytes : UPLOAD_LIMITS.listingMedia.videoMaxBytes)), 0);
    if (total > UPLOAD_LIMITS.listingMedia.aggregateMaxBytes) { additions.forEach(revokeItem); setError("The selected media exceeds the 2 GB listing quota."); return; }
    setItems((current) => normalizePrimary([...current, ...additions]));
    setError("");
  }

  function remove(id: string) {
    setItems((current) => {
      const found = current.find((item) => item.id === id);
      if (found) revokeItem(found);
      return normalizePrimary(current.filter((item) => item.id !== id));
    });
  }

  function move(id: string, direction: -1 | 1) {
    setItems((current) => {
      const index = current.findIndex((item) => item.id === id);
      const nextIndex = index + direction;
      if (index < 0 || nextIndex < 0 || nextIndex >= current.length) return current;
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(nextIndex, 0, item);
      return next;
    });
  }

  return <div id="media" className="space-y-5">
    <div role="button" tabIndex={0} onClick={() => !disabled && inputRef.current?.click()} onKeyDown={(event) => { if (!disabled && (event.key === "Enter" || event.key === " ")) inputRef.current?.click(); }} onDragOver={(event) => { event.preventDefault(); setDragActive(true); }} onDragLeave={() => setDragActive(false)} onDrop={(event: DragEvent<HTMLDivElement>) => { event.preventDefault(); setDragActive(false); if (!disabled) selectFiles(event.dataTransfer.files); }} className={cn("cursor-pointer rounded-[1.75rem] border border-dashed p-5 transition", dragActive ? "border-[color:var(--primary)] bg-[rgba(45,84,56,0.08)]" : "border-[color:var(--border)] bg-[color:var(--background-elevated)] hover:border-[color:var(--primary)]") }>
      <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm,.mov" multiple className="hidden" disabled={disabled} onChange={(event: ChangeEvent<HTMLInputElement>) => { selectFiles(event.target.files); event.target.value = ""; }} />
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between"><div className="flex items-start gap-4"><div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[color:var(--muted)]"><UploadCloud className="h-5 w-5" /></div><div><p className="font-semibold">Add photos and videos</p><p className="mt-1 text-sm text-[color:var(--foreground-soft)]">Choose multiple files once. Photos upload two at a time; videos process one at a time.</p></div></div><Button type="button" variant="outline" disabled={disabled}><ImagePlus className="mr-2 h-4 w-4" />Add media</Button></div>
    </div>
    {error ? <div className="rounded-2xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">{error}</div> : null}
    {items.length ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{items.map((item, index) => <article key={item.id} className="overflow-hidden rounded-[1.5rem] border border-[color:var(--border)] bg-card">
      <div className="relative flex h-48 items-center justify-center bg-[color:var(--muted)]">{item.type === "IMAGE" ? <Image src={item.previewUrl || "/img/default-horse.png"} alt={item.fileName} fill unoptimized className="object-cover" /> : item.posterUrl ? <Image src={item.posterUrl} alt="" fill unoptimized className="object-cover" /> : <><Film className="h-10 w-10" /><span className="sr-only">Video</span></>}</div>
      <div className="space-y-3 p-4"><div className="flex justify-between gap-2"><div className="min-w-0"><p className="truncate text-sm font-semibold">{item.fileName}</p><p className="text-xs text-[color:var(--foreground-soft)]">{formatBytes(item.fileSizeBytes)} · {statusLabel(item)}</p></div>{item.isPrimary ? <span className="h-fit rounded-full bg-[rgba(45,84,56,0.12)] px-2 py-1 text-xs">Primary</span> : null}</div>
      {(item.status === "uploading" || item.status === "processing") ? <div className="h-2 overflow-hidden rounded-full bg-[color:var(--muted)]"><div className="h-full bg-[color:var(--primary)] transition-all" style={{ width: `${item.status === "processing" ? 100 : item.progress ?? 0}%` }} /></div> : null}
      {item.error ? <p className="text-xs text-destructive">{item.error}</p> : null}
      <div className="flex flex-wrap gap-2">{item.type === "IMAGE" && !item.isPrimary ? <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setItems((current) => current.map((entry) => ({ ...entry, isPrimary: entry.id === item.id })))}><Star className="mr-1 h-3.5 w-3.5" />Primary</Button> : null}<Button type="button" size="sm" variant="outline" disabled={disabled || index === 0} onClick={() => move(item.id, -1)}><ArrowLeft className="h-3.5 w-3.5" /><span className="sr-only">Move earlier</span></Button><Button type="button" size="sm" variant="outline" disabled={disabled || index === items.length - 1} onClick={() => move(item.id, 1)}><ArrowRight className="h-3.5 w-3.5" /><span className="sr-only">Move later</span></Button>{item.status === "failed" && item.file ? <Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, status: "queued", error: undefined, progress: 0 } : entry))}><RefreshCw className="mr-1 h-3.5 w-3.5" />Retry</Button> : null}<Button type="button" size="sm" variant="outline" disabled={disabled} onClick={() => remove(item.id)}><Trash2 className="h-3.5 w-3.5" /><span className="sr-only">Remove</span></Button></div></div>
    </article>)}</div> : <div className="rounded-[1.5rem] border border-dashed p-8 text-center text-sm text-[color:var(--foreground-soft)]">No listing media yet.</div>}
  </div>;
}

function inferType(file: File): "IMAGE" | "VIDEO" | null {
  if (["image/jpeg", "image/png", "image/webp"].includes(file.type) || /\.(jpe?g|png|webp)$/i.test(file.name)) return "IMAGE";
  if (["video/mp4", "video/quicktime", "video/webm"].includes(file.type) || /\.(mp4|mov|webm)$/i.test(file.name)) return "VIDEO";
  return null;
}

function normalizePrimary(items: ListingMediaItem[]) {
  if (items.some((item) => item.type === "IMAGE" && item.isPrimary)) return items.map((item) => item.type === "VIDEO" ? { ...item, isPrimary: false } : item);
  const firstImage = items.find((item) => item.type === "IMAGE");
  return items.map((item) => ({ ...item, isPrimary: item.id === firstImage?.id }));
}

function revokeItem(item: ListingMediaItem) {
  if (item.source === "new" && item.previewUrl?.startsWith("blob:")) URL.revokeObjectURL(item.previewUrl);
}

function formatBytes(bytes: number | null) {
  if (bytes === null) return "Legacy size estimate";
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function statusLabel(item: ListingMediaItem) {
  return ({ ready: "Ready", staged: "Staged", queued: "Queued", uploading: `Uploading ${item.progress ?? 0}%`, processing: "Processing", failed: "Failed" })[item.status];
}
