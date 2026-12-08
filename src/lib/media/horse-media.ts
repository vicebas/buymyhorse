import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import path from "node:path";
import os from "node:os";
import { promisify } from "node:util";
import ffmpegPath from "ffmpeg-static";
import sharp from "sharp";

import { deletePublicAsset, uploadPublicAsset } from "@/lib/storage/public-assets";
import { detectListingMedia } from "@/lib/media/listing-media-validation";

const execFileAsync = promisify(execFile);
const resolvedFfmpegPath = process.env.FFMPEG_PATH || ffmpegPath || "ffmpeg";

type ProcessedHorseMedia = {
  type: "IMAGE" | "VIDEO";
  originalPath: string;
  processedPath: string;
  posterPath: string | null;
  mimeType: string;
  fileName: string;
  fileSizeBytes: number;
};

const globalForVideoQueue = globalThis as typeof globalThis & {
  horseVideoQueue?: Promise<void>;
};

export function enqueueHorseVideoProcessing<T>(work: () => Promise<T>) {
  const previous = globalForVideoQueue.horseVideoQueue ?? Promise.resolve();
  const result = previous.catch(() => undefined).then(work);
  globalForVideoQueue.horseVideoQueue = result.then(() => undefined, () => undefined);
  return result;
}

export async function processHorseMediaUpload({
  horseId,
  file,
}: {
  horseId: string;
  file: File;
}): Promise<ProcessedHorseMedia> {
  const bytes = Buffer.from(await file.arrayBuffer());
  const detected = detectListingMedia(bytes);
  if (!detected) {
    throw new Error("Unsupported or invalid listing media file.");
  }

  if (detected.type === "VIDEO") {
    return enqueueHorseVideoProcessing(() => processHorseMediaBytes({ horseId, file, bytes, detected }));
  }

  return processHorseMediaBytes({ horseId, file, bytes, detected });
}

async function processHorseMediaBytes({
  horseId,
  file,
  bytes,
  detected,
}: {
  horseId: string;
  file: File;
  bytes: Buffer;
  detected: NonNullable<ReturnType<typeof detectListingMedia>>;
}): Promise<ProcessedHorseMedia> {
  const mediaDir = await mkdtemp(path.join(os.tmpdir(), `horseroster-media-${horseId}-`));
  const originalsDir = path.join(mediaDir, "originals");
  const processedDir = path.join(mediaDir, "processed");
  const postersDir = path.join(mediaDir, "posters");
  const originalStoragePrefix = `horses/media/${horseId}/originals`;
  const processedStoragePrefix = `horses/media/${horseId}/processed`;
  const posterStoragePrefix = `horses/media/${horseId}/posters`;

  const baseName = buildHorseMediaBaseName(file.name);
  const originalExtension = detected.extension;
  const originalFileName = `${baseName}${originalExtension}`;
  const originalFsPath = path.join(originalsDir, originalFileName);
  const uploadedKeys: string[] = [];

  try {
    await Promise.all([
      mkdir(originalsDir, { recursive: true }),
      mkdir(processedDir, { recursive: true }),
      mkdir(postersDir, { recursive: true }),
    ]);

    await writeFile(originalFsPath, bytes);

    if (detected.type === "IMAGE") {
      const processedFileName = `${baseName}.webp`;
      const posterFileName = `${baseName}-thumb.webp`;
      const processedFsPath = path.join(processedDir, processedFileName);
      const posterFsPath = path.join(postersDir, posterFileName);
      const originalKey = `${originalStoragePrefix}/${originalFileName}`;
      const processedKey = `${processedStoragePrefix}/${processedFileName}`;
      const posterKey = `${posterStoragePrefix}/${posterFileName}`;

      await sharp(bytes)
        .rotate()
        .resize({ width: 1600, withoutEnlargement: true })
        .webp({ quality: 78 })
        .toFile(processedFsPath);

      await sharp(bytes)
        .rotate()
        .resize(480, 480, { fit: "cover", position: "attention" })
        .webp({ quality: 72 })
        .toFile(posterFsPath);

      await uploadAllOrThrow([
        uploadPublicAsset({
          key: originalKey,
          body: bytes,
          contentType: detected.mimeType,
        }).then(() => uploadedKeys.push(originalKey)),
        uploadPublicAsset({
          key: processedKey,
          body: await readFile(processedFsPath),
          contentType: "image/webp",
        }).then(() => uploadedKeys.push(processedKey)),
        uploadPublicAsset({
          key: posterKey,
          body: await readFile(posterFsPath),
          contentType: "image/webp",
        }).then(() => uploadedKeys.push(posterKey)),
      ]);

      return {
        type: "IMAGE",
        originalPath: originalKey,
        processedPath: processedKey,
        posterPath: posterKey,
        mimeType: "image/webp",
        fileName: file.name,
        fileSizeBytes: file.size,
      };
    }

    const processedFileName = `${baseName}.mp4`;
    const posterFileName = `${baseName}-poster.jpg`;
    const processedFsPath = path.join(processedDir, processedFileName);
    const posterFsPath = path.join(postersDir, posterFileName);
    const originalKey = `${originalStoragePrefix}/${originalFileName}`;
    const processedKey = `${processedStoragePrefix}/${processedFileName}`;
    const posterKey = `${posterStoragePrefix}/${posterFileName}`;

    await execFileAsync(resolvedFfmpegPath, [
      "-y",
      "-i",
      originalFsPath,
      "-vf",
      "scale='min(1280,iw)':-2",
      "-c:v",
      "libx264",
      "-preset",
      "veryfast",
      "-crf",
      "28",
      "-movflags",
      "+faststart",
      "-pix_fmt",
      "yuv420p",
      "-c:a",
      "aac",
      "-b:a",
      "128k",
      processedFsPath,
    ]);

    let posterBytes: Buffer;
    try {
      await execFileAsync(resolvedFfmpegPath, [
        "-y",
        "-ss",
        "00:00:01",
        "-i",
        processedFsPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=960:-2",
        posterFsPath,
      ]);
      posterBytes = await readFile(posterFsPath);
    } catch {
      await execFileAsync(resolvedFfmpegPath, [
        "-y",
        "-i",
        processedFsPath,
        "-frames:v",
        "1",
        "-vf",
        "scale=960:-2",
        posterFsPath,
      ]);
      posterBytes = await readFile(posterFsPath);
    }

    await uploadAllOrThrow([
      uploadPublicAsset({
        key: originalKey,
        body: bytes,
        contentType: detected.mimeType,
      }).then(() => uploadedKeys.push(originalKey)),
      uploadPublicAsset({
        key: processedKey,
        body: await readFile(processedFsPath),
        contentType: "video/mp4",
      }).then(() => uploadedKeys.push(processedKey)),
      uploadPublicAsset({
        key: posterKey,
        body: posterBytes,
        contentType: "image/jpeg",
      }).then(() => uploadedKeys.push(posterKey)),
    ]);

    return {
      type: "VIDEO",
      originalPath: originalKey,
      processedPath: processedKey,
      posterPath: posterKey,
      mimeType: "video/mp4",
      fileName: file.name,
      fileSizeBytes: file.size,
    };
  } catch (error) {
    await Promise.all(uploadedKeys.map((key) => deletePublicAsset(key).catch(() => undefined)));
    throw error;
  } finally {
    await rm(mediaDir, { recursive: true, force: true }).catch(() => null);
  }
}

export async function removeHorseMediaFiles(media: {
  originalPath: string | null;
  processedPath: string | null;
  posterPath: string | null;
}) {
  await Promise.all(
    [media.originalPath, media.processedPath, media.posterPath]
      .filter(Boolean)
      .map((filePath) => deletePublicAsset(filePath))
  );
}

async function uploadAllOrThrow(uploads: Promise<unknown>[]) {
  const results = await Promise.allSettled(uploads);
  const failure = results.find((result): result is PromiseRejectedResult => result.status === "rejected");
  if (failure) throw failure.reason;
}

export function safeFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_");
}

export function getExtensionFromMimeType(mimeType: string) {
  if (mimeType.includes("png")) return ".png";
  if (mimeType.includes("jpeg") || mimeType.includes("jpg")) return ".jpg";
  if (mimeType.includes("webp")) return ".webp";
  if (mimeType.includes("mp4")) return ".mp4";
  if (mimeType.includes("quicktime")) return ".mov";
  if (mimeType.includes("webm")) return ".webm";
  return ".bin";
}

export function buildHorseMediaBaseName(fileName: string) {
  return `${Date.now()}-${safeFileName(fileName.replace(/\.[^/.]+$/, ""))}`;
}
