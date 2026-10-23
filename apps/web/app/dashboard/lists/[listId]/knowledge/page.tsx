import { notFound } from "next/navigation";
import KnowledgeEditor from "@/components/dashboard/knowledge/KnowledgeEditor";
import { api } from "@/server/api/client";
import { TRPCError } from "@trpc/server";

export default async function KnowledgePage({
  params,
}: {
  params: Promise<{ listId: string }>;
}) {
  const { listId } = await params;
  try {
    const data = await api.knowledge.get({ listId });
    return <KnowledgeEditor key={listId} initialData={data} />;
  } catch (error) {
    if (
      error instanceof TRPCError &&
      ["NOT_FOUND", "BAD_REQUEST"].includes(error.code)
    )
      notFound();
    throw error;
  }
}
