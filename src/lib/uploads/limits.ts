const MEBIBYTE = 1024 * 1024;
const GIBIBYTE = 1024 * MEBIBYTE;

export const UPLOAD_LIMITS = {
  listingMedia: {
    photoMaxBytes: 10 * MEBIBYTE,
    videoMaxBytes: 250 * MEBIBYTE,
    aggregateMaxBytes: 2 * GIBIBYTE,
    galleryPhotoMaxCount: 20,
  },
  messageAttachments: {
    imageMaxBytes: 10 * MEBIBYTE,
    videoMaxBytes: 75 * MEBIBYTE,
    aggregateMaxBytes: 100 * MEBIBYTE,
    maxFileCount: 4,
  },
  records: {
    fileMaxBytes: 100 * MEBIBYTE,
    batchMaxBytes: 250 * MEBIBYTE,
    maxFileCount: 10,
  },
} as const;

export function isWithinByteLimit(size: number, maximum: number) {
  return Number.isFinite(size) && size >= 0 && size <= maximum;
}

export function getAggregateBytes(sizes: readonly number[]) {
  return sizes.reduce((total, size) => total + size, 0);
}
