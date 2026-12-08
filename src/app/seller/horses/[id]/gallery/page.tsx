import { redirect } from "next/navigation";

export default async function LegacyHorseGalleryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/mybarn/horses/${id}/edit#media`);
}
