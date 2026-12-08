import { getServerSession } from "next-auth";
import { redirect, notFound } from "next/navigation";

import prisma from "@/lib/db/prisma";
import { authOptions } from "@/lib/auth/options";
import { getUserAppHeaderVariant } from "@/lib/auth/get-user-app-header-variant";
import ResolvedAppHeader from "@/components/layout/resolved-app-header";
import SellerConversationPanel from "@/components/seller/seller-conversation-panel";
import { markBuyerConversationRead } from "@/lib/notifications/seller";

export default async function BuyerConversationPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  const session = await getServerSession(authOptions);

  if (!session?.user?.id) {
    redirect("/login");
  }

  const headerVariant = await getUserAppHeaderVariant(session.user.id);

  const conversation = await prisma.horseConversation.findUnique({
    where: {
      id,
    },
    include: {
      horse: {
        select: {
          id: true,
          name: true,
        },
      },
      sellerProfile: {
        select: {
          displayName: true,
        },
      },
      messages: {
        orderBy: {
          createdAt: "asc",
        },
        include: {
          sender: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      },
    },
  });

  if (!conversation || conversation.buyerId !== session.user.id) {
    notFound();
  }

  await markBuyerConversationRead(conversation.id, session.user.id);

  return (
    <main className="min-h-screen bg-[color:var(--background)] text-[color:var(--foreground)]">
      <ResolvedAppHeader variant={headerVariant} />

      <section className="mx-auto max-w-5xl px-6 py-10">
        <div className="mb-8">
          <p className="mono text-sm font-medium uppercase tracking-[0.18em] text-[color:var(--foreground-soft)]">
            Conversation
          </p>
          <h1 className="mt-2 text-4xl font-extrabold">{conversation.horse.name}</h1>
          <p className="mt-3 text-[color:var(--foreground-soft)]">
            Barn: {conversation.sellerProfile.displayName}
          </p>
        </div>

        <SellerConversationPanel
          conversationId={conversation.id}
          currentUserId={session.user.id}
          initialMessages={conversation.messages}
          participantName={conversation.sellerProfile.displayName}
        />
      </section>
    </main>
  );
}
