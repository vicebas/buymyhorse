import { UPLOAD_LIMITS } from "@/lib/uploads/limits";

export const HORSE_GALLERY_MAX_IMAGES = UPLOAD_LIMITS.listingMedia.galleryPhotoMaxCount;
export const HORSE_IMAGE_MAX_BYTES = UPLOAD_LIMITS.listingMedia.photoMaxBytes;
export const HORSE_VIDEO_MAX_BYTES = UPLOAD_LIMITS.listingMedia.videoMaxBytes;

export function getHorseMediaLimitSummary() {
  return `${HORSE_GALLERY_MAX_IMAGES} gallery photos max • unlimited video count within 2 GB total • 10 MB per image • 250 MB per video`;
}
