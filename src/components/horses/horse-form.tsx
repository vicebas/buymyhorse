"use client";

import type { Dispatch, FormEvent, ReactNode, SetStateAction } from "react";
import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Megaphone, NotebookPen } from "lucide-react";

import AICopyGenerator from "@/components/ai/ai-copy-generator";
import HorseMultiSelect from "@/components/horses/horse-multi-select";
import HorseListingMediaManager, {
  createInitialListingMedia,
  type ExistingListingMedia,
  type ListingMediaItem,
} from "@/components/horses/horse-listing-media-manager";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { HORSE_DIVISION_CONTEXTS } from "@/lib/horses/listing-option-definitions";

type SelectOption = {
  id: string;
  label: string;
  sortOrder: number;
  isActive: boolean;
};

type DisciplineOption = SelectOption & {
  divisionOptions: SelectOption[];
};

type HorseFormValues = {
  name: string;
  age: string;
  description: string;
  height: string;
  location: string;
  isPublished: boolean;
  image?: string | null;
  primaryImageFileSizeBytes?: number | null;
  usefNumber: string;
  keyDetails: string;
  breedOptionId: string;
  sexOptionId: string;
  primaryDisciplineId: string;
  pricingVisibilityOptionId: string;
  saleTypeIds: string[];
  colorOptionId: string;
  importStatusOptionId: string;
  secondaryDisciplineIds: string[];
  bestSuitedForIds: string[];
  currentlyCompetingInIds: string[];
  experiencedThroughIds: string[];
  feiPassport: boolean;
  equiVaultAvailable: boolean;
  sire: string;
  dam: string;
  damSire: string;
  showHighlights: string;
};

interface HorseFormProps {
  mode: "create" | "edit";
  options: {
    disciplines: DisciplineOption[];
    idealRiders: SelectOption[];
    pricingVisibility: SelectOption[];
    saleTypes: SelectOption[];
    breeds: SelectOption[];
    sires: SelectOption[];
    dams: SelectOption[];
    damSires: SelectOption[];
    sexes: SelectOption[];
    colors: SelectOption[];
    importStatuses: SelectOption[];
  };
  initialValues?: Partial<HorseFormValues>;
  horseId?: string;
  existingMedia?: ExistingListingMedia[];
}

const defaultValues: HorseFormValues = {
  name: "",
  age: "",
  description: "",
  height: "",
  location: "",
  isPublished: true,
  image: null,
  primaryImageFileSizeBytes: null,
  usefNumber: "",
  keyDetails: "",
  breedOptionId: "",
  sexOptionId: "",
  primaryDisciplineId: "",
  pricingVisibilityOptionId: "",
  saleTypeIds: [],
  colorOptionId: "",
  importStatusOptionId: "",
  secondaryDisciplineIds: [],
  bestSuitedForIds: [],
  currentlyCompetingInIds: [],
  experiencedThroughIds: [],
  feiPassport: false,
  equiVaultAvailable: false,
  sire: "",
  dam: "",
  damSire: "",
  showHighlights: "",
};

const selectClasses =
  "flex h-10 w-full rounded-lg border border-input bg-[color:var(--background-elevated)] px-3 py-2 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

function FormSection({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-[2rem] border border-[color:var(--border)] bg-card p-6 shadow-[var(--shadow-card)] md:p-8">
      <div className="flex flex-col gap-4 border-b border-[color:var(--border)] pb-5 md:flex-row md:items-start">
        {icon ? (
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[color:var(--muted)] text-[color:var(--foreground-strong)]">
            {icon}
          </div>
        ) : null}

        <div>
          <h2 className="text-2xl font-extrabold text-[color:var(--foreground-strong)]">{title}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[color:var(--foreground-soft)]">{description}</p>
        </div>
      </div>

      <div className="mt-6">{children}</div>
    </section>
  );
}

export default function HorseForm({
  mode,
  options,
  initialValues,
  horseId,
  existingMedia = [],
}: HorseFormProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [activeHorseId, setActiveHorseId] = useState(horseId || "");

  const values: HorseFormValues = {
    ...defaultValues,
    ...initialValues,
  };

  const [description, setDescription] = useState(values.description);
  const [primaryDisciplineId, setPrimaryDisciplineId] = useState(values.primaryDisciplineId);
  const [secondaryDisciplineIds, setSecondaryDisciplineIds] = useState(values.secondaryDisciplineIds);
  const [bestSuitedForIds, setBestSuitedForIds] = useState(values.bestSuitedForIds);
  const [currentlyCompetingInIds, setCurrentlyCompetingInIds] = useState(values.currentlyCompetingInIds);
  const [experiencedThroughIds, setExperiencedThroughIds] = useState(values.experiencedThroughIds);
  const [saleTypeIds, setSaleTypeIds] = useState(values.saleTypeIds);
  const [mediaItems, setMediaItems] = useState<ListingMediaItem[]>(() =>
    createInitialListingMedia(values.image, values.primaryImageFileSizeBytes, existingMedia)
  );

  const visibleDivisionOptions = useMemo(() => {
    const activeDisciplineIds = new Set([primaryDisciplineId, ...secondaryDisciplineIds].filter(Boolean));
    return options.disciplines.flatMap((discipline) =>
      activeDisciplineIds.has(discipline.id)
        ? discipline.divisionOptions.map((division) => ({
            ...division,
            disciplineLabel: discipline.label,
          }))
        : []
    );
  }, [options.disciplines, primaryDisciplineId, secondaryDisciplineIds]);

  function getContextLabels(ids: string[]) {
    return ids
      .map((id) => visibleDivisionOptions.find((option) => option.id === id)?.label || "")
      .filter(Boolean)
      .join(", ");
  }

  function getDescriptionContext() {
    const formData = formRef.current ? new FormData(formRef.current) : new FormData();
    const selectedBestSuitedFor = formData.getAll("bestSuitedForIds").map(String);
    const selectedCurrentlyShowing = formData.getAll("currentlyCompetingInIds").map(String);
    const selectedExperiencedThrough = formData.getAll("experiencedThroughIds").map(String);

    return {
      name: String(formData.get("name") || "").trim(),
      breed: String(options.breeds.find((option) => option.id === String(formData.get("breedOptionId") || ""))?.label || ""),
      age: String(formData.get("age") || "").trim(),
      discipline: String(
        options.disciplines.find((option) => option.id === String(formData.get("primaryDisciplineId") || ""))?.label || ""
      ),
      currentlyShowing: getContextLabels(selectedCurrentlyShowing),
      experiencedThrough: getContextLabels(selectedExperiencedThrough),
      bestSuitedFor: getContextLabels(selectedBestSuitedFor),
      height: String(formData.get("height") || "").trim(),
      gender: String(options.sexes.find((option) => option.id === String(formData.get("sexOptionId") || ""))?.label || ""),
      location: String(formData.get("location") || "").trim(),
      price: String(
        options.pricingVisibility.find((option) => option.id === String(formData.get("pricingVisibilityOptionId") || ""))?.label || ""
      ),
      keyDetails: String(formData.get("keyDetails") || "").trim(),
      description: String(formData.get("description") || description || "").trim(),
    };
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setSubmitError("");
    setLoading(true);
    try {
      let targetHorseId = activeHorseId;
      if (!targetHorseId) {
        const draftResponse = await fetch("/api/horses/create", { method: "POST", body: new FormData(e.currentTarget) });
        const draft = await draftResponse.json().catch(() => null);
        if (!draftResponse.ok || !draft?.horseId) throw new Error(draft?.error || "Could not create the draft.");
        targetHorseId = draft.horseId;
        setActiveHorseId(targetHorseId);
        window.history.replaceState(window.history.state, "", `/mybarn/horses/${targetHorseId}/edit#media`);
      }

      const pending = mediaItems.filter((item) => item.source === "new" && item.file && (item.status === "queued" || item.status === "failed"));
      const uploaded = new Map<string, ListingMediaItem>();
      await runWithConcurrency(pending.filter((item) => item.type === "IMAGE"), 2, async (item) => { uploaded.set(item.id, await uploadMedia(targetHorseId, item, setMediaItems)); });
      for (const item of pending.filter((entry) => entry.type === "VIDEO")) uploaded.set(item.id, await uploadMedia(targetHorseId, item, setMediaItems));

      const finalItems = mediaItems.map((item) => uploaded.get(item.id) || item);
      setMediaItems(finalItems);
      if (finalItems.some((item) => item.status === "failed" || item.source === "new")) {
        setSubmitError("Some media could not be uploaded. The draft and successful uploads are safe; retry the failed items.");
        return;
      }

      const finalForm = new FormData(e.currentTarget);
      finalForm.set("mediaPlan", JSON.stringify(finalItems.map((item) => ({ id: item.id, source: item.source, mediaId: item.mediaId, isPrimary: item.isPrimary }))));
      const response = await fetch(`/api/horses/${targetHorseId}/update`, { method: "POST", body: finalForm });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || "Could not save this horse right now.");
      router.push("/mybarn");
      router.refresh();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "Could not save this horse right now.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="space-y-8">
      <FormSection
        icon={<Megaphone className="h-5 w-5" />}
        title="Listing Media"
        description="Add photos and videos, choose the primary photo, and arrange the public gallery in one place."
      >
        <HorseListingMediaManager items={mediaItems} setItems={setMediaItems} disabled={loading} />
      </FormSection>

      <FormSection
        icon={<NotebookPen className="h-5 w-5" />}
        title="Basic Details"
        description="Set the horse identity, structured listing fields, and the metadata buyers will filter by first."
      >
        <div className="grid gap-5 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label htmlFor="name">Horse Name</Label>
            <Input id="name" name="name" placeholder="e.g. Sterling Knight" defaultValue={values.name} required />
          </div>

          <div className="md:col-span-2">
            <HorseMultiSelect
              label="Sale Type"
              name="saleTypeIds"
              options={options.saleTypes}
              selected={saleTypeIds}
              onChange={setSaleTypeIds}
              placeholder="Select sale type"
            />
          </div>

          <SelectField id="pricingVisibilityOptionId" label="Pricing Visibility" defaultValue={values.pricingVisibilityOptionId} options={options.pricingVisibility} placeholder="Select pricing visibility" />
          <SelectField id="breedOptionId" label="Breed" defaultValue={values.breedOptionId} options={options.breeds} placeholder="Select breed" />
          <SelectField id="sexOptionId" label="Sex" defaultValue={values.sexOptionId} options={options.sexes} placeholder="Select sex" />
          <SelectField id="colorOptionId" label="Color" defaultValue={values.colorOptionId} options={options.colors} placeholder="Select color" />
          <SelectField id="importStatusOptionId" label="Import Status" defaultValue={values.importStatusOptionId} options={options.importStatuses} placeholder="Select import status" />

          <div>
            <Label htmlFor="age">Age (years)</Label>
            <Input id="age" name="age" type="number" placeholder="e.g. 8" defaultValue={values.age} />
          </div>

          <div>
            <Label htmlFor="height">Height (hands)</Label>
            <Input id="height" name="height" placeholder="e.g. 16.2" defaultValue={values.height} />
          </div>

          <div className="md:col-span-2">
            <Label htmlFor="location">Location</Label>
            <Input id="location" name="location" placeholder="e.g. Wellington, FL" defaultValue={values.location} />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="usefNumber">USEF Number</Label>
            <Input id="usefNumber" name="usefNumber" maxLength={32} placeholder="Optional USEF number" defaultValue={values.usefNumber} />
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Bloodlines"
        description="Optional bloodline details for the completed horse profile."
      >
        <div className="grid gap-5 md:grid-cols-3">
          <div>
            <Label htmlFor="sire">Sire</Label>
            <Input id="sire" name="sire" placeholder="Enter sire" defaultValue={values.sire} />
          </div>
          <div>
            <Label htmlFor="dam">Dam</Label>
            <Input id="dam" name="dam" placeholder="Enter dam" defaultValue={values.dam} />
          </div>
          <div>
            <Label htmlFor="damSire">Dam Sire</Label>
            <Input id="damSire" name="damSire" placeholder="Enter dam sire" defaultValue={values.damSire} />
          </div>
        </div>
      </FormSection>

      <FormSection
        title="Discipline Setup"
        description="Choose the primary discipline, crossover disciplines, and the divisions buyers should discover this horse through."
      >
        <div className="space-y-6">
          <SelectField
            id="primaryDisciplineId"
            label="Primary Discipline"
            defaultValue={values.primaryDisciplineId}
            options={options.disciplines}
            placeholder="Select primary discipline"
            onChange={setPrimaryDisciplineId}
          />

          <HorseMultiSelect
            label="Secondary Disciplines"
            name="secondaryDisciplineIds"
            options={options.disciplines.filter((discipline) => discipline.id !== primaryDisciplineId)}
            selected={secondaryDisciplineIds}
            onChange={setSecondaryDisciplineIds}
            placeholder="Select secondary disciplines"
          />

          {HORSE_DIVISION_CONTEXTS.map((context) => (
            <HorseMultiSelect
              key={context.key}
              label={context.label}
              name={context.formKey}
              options={visibleDivisionOptions}
              selected={getSelectedValues(context.formKey, {
                bestSuitedForIds,
                currentlyCompetingInIds,
                experiencedThroughIds,
              })}
              onChange={getDivisionSetter(context.formKey, {
                setBestSuitedForIds,
                setCurrentlyCompetingInIds,
                setExperiencedThroughIds,
              })}
              helperText="Optional. Use these to show current record or highest experience level."
              placeholder={`Select ${context.label.toLowerCase()}`}
            />
          ))}
        </div>
      </FormSection>

      <FormSection
        title="Description"
        description="Use this space for temperament, training, competition history, suitability, and the details buyers need before they reach out."
      >
        <div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Label htmlFor="description">Horse Description</Label>
            <AICopyGenerator entityType="horse" targetField="description" scope={mode === "create" ? "horse-create" : "horse-edit"} mode={mode} horseId={activeHorseId || horseId} title="Generate horse description" description="Review the English draft, then Replace or Add it to the horse description field." getContext={getDescriptionContext} onReplace={(nextValue) => setDescription(nextValue.trim())} onAppend={(nextValue) => setDescription((current) => current.trim() ? `${current.trim()}\n\n${nextValue.trim()}` : nextValue.trim())} />
          </div>
          <Textarea id="description" name="description" required className="mt-2 min-h-40" placeholder="Describe your horse's temperament, training, achievements, and best fit." value={description} onChange={(event) => setDescription(event.target.value)} />
        </div>
      </FormSection>

      <FormSection title="Key Info" description="Add optional quick facts buyers can scan fast on the public profile. Use one line per highlight.">
        <div className="space-y-5">
          <div>
            <Label htmlFor="keyDetails">Key details</Label>
            <Textarea
              id="keyDetails"
              name="keyDetails"
              className="mt-2 min-h-32"
              placeholder={"One detail per line\nSmooth, comfortable gait\nRecent show mileage\nAmateur friendly"}
              defaultValue={values.keyDetails}
            />
          </div>

          <div>
            <Label htmlFor="showHighlights">Show Highlights</Label>
            <Textarea
              id="showHighlights"
              name="showHighlights"
              className="mt-2 min-h-28"
              placeholder="Optional competition highlights or notable results"
              defaultValue={values.showHighlights}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <label className="flex items-center gap-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background-elevated)] p-4 text-sm text-[color:var(--foreground)]">
              <input type="checkbox" name="feiPassport" defaultChecked={values.feiPassport} className="h-4 w-4 rounded border-[color:var(--border)]" />
              FEI Passport Available
            </label>
            <label className="flex items-center gap-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--background-elevated)] p-4 text-sm text-[color:var(--foreground)]">
              <input type="checkbox" name="equiVaultAvailable" defaultChecked={values.equiVaultAvailable} className="h-4 w-4 rounded border-[color:var(--border)]" />
              Records Available
            </label>
          </div>
        </div>
      </FormSection>

      <section className="rounded-[2rem] border border-[color:var(--border)] bg-card p-6 shadow-[var(--shadow-card)]">
        <label className="flex items-start gap-4">
          <input type="checkbox" name="isPublished" className="mt-1 h-4 w-4 accent-[color:var(--primary)]" defaultChecked={values.isPublished} />
          <div>
            <p className="text-base font-semibold text-[color:var(--foreground-strong)]">Add to Marketplace</p>
            <p className="mt-1 text-sm text-[color:var(--foreground-soft)]">
              Publish this horse to public browsing surfaces so buyers can discover it outside MyBarn.
            </p>
          </div>
        </label>
      </section>

      {submitError ? (
        <div className="rounded-2xl border border-destructive/20 bg-destructive/10 px-4 py-3 text-sm text-destructive">
          {submitError}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Button type="button" variant="outline" onClick={() => router.push("/mybarn")}>
          Cancel
        </Button>

        <Button type="submit" disabled={loading}>
          {loading ? (
            <>
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              {mode === "create" ? "Creating..." : "Saving..."}
            </>
          ) : mode === "create" ? (
            "Add to MyBarn"
          ) : (
            "Save Changes"
          )}
        </Button>
      </div>
    </form>
  );
}

function SelectField({
  id,
  label,
  defaultValue,
  options,
  placeholder = "Select an option",
  onChange,
}: {
  id: string;
  label: string;
  defaultValue: string;
  options: Array<{ id: string; label: string }>;
  placeholder?: string;
  onChange?: (value: string) => void;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <select id={id} name={id} className={selectClasses} defaultValue={defaultValue} onChange={(event) => onChange?.(event.target.value)}>
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

function getSelectedValues(
  formKey: string,
  values: {
    bestSuitedForIds: string[];
    currentlyCompetingInIds: string[];
    experiencedThroughIds: string[];
  }
) {
  switch (formKey) {
    case "bestSuitedForIds":
      return values.bestSuitedForIds;
    case "currentlyCompetingInIds":
      return values.currentlyCompetingInIds;
    case "experiencedThroughIds":
      return values.experiencedThroughIds;
    default:
      return [];
  }
}

function getDivisionSetter(
  formKey: string,
  setters: {
    setBestSuitedForIds: (values: string[]) => void;
    setCurrentlyCompetingInIds: (values: string[]) => void;
    setExperiencedThroughIds: (values: string[]) => void;
  }
) {
  switch (formKey) {
    case "bestSuitedForIds":
      return setters.setBestSuitedForIds;
    case "currentlyCompetingInIds":
      return setters.setCurrentlyCompetingInIds;
    case "experiencedThroughIds":
      return setters.setExperiencedThroughIds;
    default:
      return () => undefined;
  }
}

async function runWithConcurrency<T>(items: T[], concurrency: number, worker: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await worker(item);
    }
  }));
}

function uploadMedia(
  horseId: string,
  item: ListingMediaItem,
  setItems: Dispatch<SetStateAction<ListingMediaItem[]>>,
) {
  return new Promise<ListingMediaItem>((resolve) => {
    if (!item.file) return resolve({ ...item, status: "failed", error: "The local file is no longer available." });
    const update = (changes: Partial<ListingMediaItem>) => setItems((current) => current.map((entry) => entry.id === item.id ? { ...entry, ...changes } : entry));
    update({ status: "uploading", progress: 0, error: undefined });
    const request = new XMLHttpRequest();
    request.open("POST", `/api/horses/${horseId}/media`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) update({ progress: Math.min(99, Math.round((event.loaded / event.total) * 100)) });
    };
    request.upload.onload = () => update({ status: "processing", progress: 100 });
    request.onload = () => {
      const data = parseJson(request.responseText);
      if (request.status < 200 || request.status >= 300 || !data?.media?.id) {
        const failed = { ...item, status: "failed" as const, progress: 0, error: data?.error || "Upload failed." };
        update(failed);
        resolve(failed);
        return;
      }
      const media = data.media;
      const ready: ListingMediaItem = {
        ...item,
        source: "media",
        mediaId: media.id,
        type: media.type,
        fileName: media.fileName,
        fileSizeBytes: media.fileSizeBytes,
        previewUrl: resolveUploadedPath(media.processedPath || media.originalPath),
        posterUrl: resolveUploadedPath(media.posterPath),
        status: "staged",
        progress: 100,
        error: undefined,
      };
      update(ready);
      resolve(ready);
    };
    request.onerror = () => {
      const failed = { ...item, status: "failed" as const, progress: 0, error: "Network error while uploading." };
      update(failed);
      resolve(failed);
    };
    const form = new FormData();
    form.set("media", item.file);
    request.send(form);
  });
}

function parseJson(value: string) {
  try { return JSON.parse(value); } catch { return null; }
}

function resolveUploadedPath(path: string | null | undefined) {
  if (!path) return null;
  if (path.startsWith("http") || path.startsWith("/")) return path;
  const base = process.env.NEXT_PUBLIC_PUBLIC_ASSET_BASE_URL?.replace(/\/$/, "");
  return base ? `${base}/${path.replace(/^\/+/, "")}` : null;
}
