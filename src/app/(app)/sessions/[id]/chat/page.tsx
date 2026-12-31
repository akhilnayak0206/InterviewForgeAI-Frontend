import { ChatSection } from "@/features/chat/ChatSection";

export const instant = false;

export default async function ChatPage({ params }: PageProps<"/sessions/[id]/chat">) {
  const { id } = await params;
  return <ChatSection sessionId={id} />;
}
