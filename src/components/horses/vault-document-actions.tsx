"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DOCUMENT_CATEGORY_OPTIONS, formatDocumentCategory } from "@/lib/vault/document-categories";
import RecordPreviewButton from "@/components/records/record-preview-button";

export default function VaultDocumentActions({
  horseId,
  document,
}: {
  horseId: string;
  document: {
    id: string;
    title: string;
    category: string;
  };
}) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(document.title);
  const [category, setCategory] = useState(document.category);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [changingFile, setChangingFile] = useState(false);
  const [replacementFile, setReplacementFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState("");

  async function handleSave() {
    setSaving(true);
    setError("");

    const res = await fetch(`/api/horses/${horseId}/documents/${document.id}`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        title,
        category,
      }),
    });

    const data = await res.json();
    setSaving(false);

    if (!res.ok) {
      setError(data.error || "Unable to update the record.");
      return;
    }

    setEditing(false);
    router.refresh();
  }

  async function handleDelete() {
    const confirmed = window.confirm("Delete this record?");

    if (!confirmed) {
      return;
    }

    setDeleting(true);
    setError("");

    const res = await fetch(`/api/horses/${horseId}/documents/${document.id}`, {
      method: "DELETE",
    });

    const data = await res.json();
    setDeleting(false);

    if (!res.ok) {
      setError(data.error || "Unable to delete the record.");
      return;
    }

    router.refresh();
  }

  function handleCancel() {
    setEditing(false);
    setTitle(document.title);
    setCategory(document.category);
    setError("");
  }

  function handleReplaceFile() {
    if (!replacementFile) {
      setError("Choose a replacement file.");
      return;
    }

    setSaving(true);
    setError("");
    setUploadProgress(0);

    const formData = new FormData();
    formData.set("file", replacementFile);

    const request = new XMLHttpRequest();
    request.open("POST", `/api/horses/${horseId}/documents/${document.id}/replace`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        setUploadProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      setSaving(false);
      let data: { error?: string } = {};
      try {
        data = JSON.parse(request.responseText || "{}") as { error?: string };
      } catch {
        // Keep the generic error when an intermediary returns a non-JSON response.
      }

      if (request.status < 200 || request.status >= 300) {
        setError(data.error || "Unable to replace the record file.");
        return;
      }

      setChangingFile(false);
      setReplacementFile(null);
      setUploadProgress(0);
      router.refresh();
    };
    request.onerror = () => {
      setSaving(false);
      setError("Unable to replace the record file.");
    };
    request.send(formData);
  }

  if (changingFile) {
    return (
      <div className="w-full space-y-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background-elevated)] p-4">
        <div className="space-y-2">
          <label className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--foreground-soft)]">
            Replacement file
          </label>
          <Input
            type="file"
            onChange={(event) => {
              setReplacementFile(event.target.files?.[0] ?? null);
              setError("");
              setUploadProgress(0);
            }}
            disabled={saving}
          />
          <p className="text-xs text-[color:var(--foreground-soft)]">
            The current file will be permanently removed after the replacement succeeds. Maximum 100 MB.
          </p>
        </div>

        {saving ? (
          <div className="space-y-2" aria-live="polite">
            <div className="h-2 overflow-hidden rounded-full bg-[color:var(--muted)]">
              <div className="h-full bg-[color:var(--primary)] transition-[width]" style={{ width: `${uploadProgress}%` }} />
            </div>
            <p className="text-xs text-[color:var(--foreground-soft)]">Uploading {uploadProgress}%</p>
          </div>
        ) : null}

        {error ? (
          <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
            {error}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            onClick={() => {
              setChangingFile(false);
              setReplacementFile(null);
              setUploadProgress(0);
              setError("");
            }}
          >
            Cancel
          </Button>
          <Button type="button" onClick={handleReplaceFile} disabled={saving || !replacementFile}>
            {saving ? "Replacing..." : "Replace file"}
          </Button>
        </div>
      </div>
    );
  }

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center justify-end gap-2">
        <RecordPreviewButton endpoint={`/api/horses/${horseId}/documents/${document.id}/preview`} />
        <span className="rounded-full bg-[color:var(--background-elevated)] px-3 py-1 text-xs font-medium text-[color:var(--foreground-soft)]">
          Category: {formatDocumentCategory(document.category)}
        </span>
        <Button type="button" variant="outline" onClick={() => setEditing(true)}>
          Edit
        </Button>
        <Button type="button" variant="outline" onClick={() => setChangingFile(true)}>
          Change file
        </Button>
        <Button type="button" variant="outline" onClick={handleDelete} disabled={deleting}>
          {deleting ? "Deleting..." : "Delete"}
        </Button>
      </div>
    );
  }

  return (
    <div className="w-full space-y-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background-elevated)] p-4">
      <div className="space-y-2">
        <label className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--foreground-soft)]">
          Title
        </label>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} />
      </div>

      <div className="space-y-2">
        <label className="text-xs font-medium uppercase tracking-[0.14em] text-[color:var(--foreground-soft)]">
          Category
        </label>
        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          className="flex h-10 w-full rounded-lg border border-input bg-[color:var(--background)] px-3 py-2 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {DOCUMENT_CATEGORY_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>

      {error ? (
        <div className="rounded-xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={handleCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="button" onClick={handleSave} disabled={saving || deleting}>
          {saving ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </div>
  );
}
