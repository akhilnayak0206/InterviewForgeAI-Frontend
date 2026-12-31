import { InterviewSection } from "@/features/interview/InterviewSection";

export const instant = false;

export default async function InterviewPage({ params }: PageProps<"/sessions/[id]/interview">) {
  const { id } = await params;
  return <InterviewSection sessionId={id} />;
}
