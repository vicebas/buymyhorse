import { redirect } from "next/navigation";

export default async function LegacyHorseRecordsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/mybarn/horses/${id}/records`);
}
