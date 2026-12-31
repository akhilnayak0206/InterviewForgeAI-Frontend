import { HistorySection } from "@/features/messages/HistorySection";

export const instant = false;

export default async function HistoryPage({ params }: PageProps<"/sessions/[id]/history">) {
  const { id } = await params;
  return <HistorySection sessionId={id} />;
}
