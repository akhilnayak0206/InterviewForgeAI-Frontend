import { DocumentsSection } from "@/features/documents/DocumentsSection";

export const instant = false;

export default async function DocumentsPage({ params }: PageProps<"/sessions/[id]/documents">) {
  const { id } = await params;
  return <DocumentsSection sessionId={id} />;
}
