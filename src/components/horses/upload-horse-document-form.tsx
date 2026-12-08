"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DOCUMENT_CATEGORY_OPTIONS } from "@/lib/vault/document-categories";
import { UPLOAD_LIMITS } from "@/lib/uploads/limits";

type QueueItem = { id: string; file: File; title: string; category: string; status: "queued" | "uploading" | "success" | "failed"; progress: number; error?: string };

export default function UploadHorseDocumentForm({ horseId }: { horseId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [items, setItems] = useState<QueueItem[]>([]);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const update = (id: string, patch: Partial<QueueItem>) => setItems((current) => current.map((item) => item.id === id ? { ...item, ...patch } : item));

  function addFiles(files: FileList | null) {
    if (!files) return;
    const additions = Array.from(files);
    if (items.filter((item) => item.status !== "success").length + additions.length > UPLOAD_LIMITS.records.maxFileCount) return setError("Select up to 10 records at a time.");
    if (additions.some((file) => file.size <= 0 || file.size > UPLOAD_LIMITS.records.fileMaxBytes)) return setError("Each record must be non-empty and 100 MB or smaller.");
    const bytes = items.filter((item) => item.status !== "success").reduce((total, item) => total + item.file.size, 0) + additions.reduce((total, file) => total + file.size, 0);
    if (bytes > UPLOAD_LIMITS.records.batchMaxBytes) return setError("The record batch cannot exceed 250 MB.");
    setError("");
    setItems((current) => [...current, ...additions.map((file, index) => ({ id: `${Date.now()}-${index}-${file.name}`, file, title: file.name.replace(/\.[^.]+$/, ""), category: "OTHER", status: "queued" as const, progress: 0 }))]);
  }

  function upload(item: QueueItem) {
    return new Promise<void>((resolve) => {
      update(item.id, { status: "uploading", progress: 0, error: undefined });
      const data = new FormData(); data.append("title", item.title.trim()); data.append("category", item.category); data.append("file", item.file);
      const xhr = new XMLHttpRequest(); xhr.open("POST", `/api/horses/${horseId}/documents`);
      xhr.upload.onprogress = (event) => event.lengthComputable && update(item.id, { progress: Math.round(event.loaded / event.total * 100) });
      xhr.onload = () => { let body: { error?: string } = {}; try { body = JSON.parse(xhr.responseText); } catch {} update(item.id, xhr.status >= 200 && xhr.status < 300 ? { status: "success", progress: 100 } : { status: "failed", error: body.error || "Upload failed." }); resolve(); };
      xhr.onerror = () => { update(item.id, { status: "failed", error: "Network error." }); resolve(); };
      xhr.send(data);
    });
  }

  async function uploadPending() {
    const pending = items.filter((item) => item.status === "queued" || item.status === "failed");
    if (!pending.length) return;
    if (pending.some((item) => !item.title.trim())) return setError("Every record needs a title.");
    setRunning(true); setError("");
    for (let index = 0; index < pending.length; index += 2) await Promise.all(pending.slice(index, index + 2).map(upload));
    setRunning(false); router.refresh();
  }

  return <div className="space-y-4">
    <input ref={inputRef} type="file" multiple className="hidden" onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
    <Button type="button" variant="outline" onClick={() => inputRef.current?.click()} disabled={running}><Plus className="mr-2 h-4 w-4" />Add Records</Button>
    {items.map((item) => <div key={item.id} className="rounded-2xl border border-[color:var(--border)] p-4">
      <div className="grid gap-3 md:grid-cols-[1fr_180px_auto]">
        <div><p className="mb-1 truncate text-xs text-[color:var(--foreground-soft)]">{item.file.name}</p><Input aria-label={`Record title for ${item.file.name}`} value={item.title} disabled={running || item.status === "success"} onChange={(event) => update(item.id, { title: event.target.value })} /></div>
        <select aria-label={`Category for ${item.file.name}`} value={item.category} disabled={running || item.status === "success"} onChange={(event) => update(item.id, { category: event.target.value })} className="h-10 rounded-lg border border-input bg-[color:var(--background-elevated)] px-3 text-sm">{DOCUMENT_CATEGORY_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
        <Button type="button" variant="outline" aria-label={`Remove ${item.file.name}`} disabled={running || item.status === "success"} onClick={() => setItems((current) => current.filter((entry) => entry.id !== item.id))}><Trash2 className="h-4 w-4" /></Button>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-[color:var(--muted)]"><div className="h-full bg-[color:var(--accent)] transition-all" style={{ width: `${item.progress}%` }} /></div>
      <p className={`mt-2 text-xs ${item.status === "failed" ? "text-destructive" : "text-[color:var(--foreground-soft)]"}`}>{item.status === "failed" ? item.error : item.status}</p>
    </div>)}
    {error ? <p className="text-sm text-destructive">{error}</p> : null}
    {items.some((item) => item.status !== "success") ? <Button type="button" className="w-full" disabled={running} onClick={uploadPending}>{running ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Uploading</> : "Upload Records"}</Button> : null}
  </div>;
}
