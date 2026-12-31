import { redirect } from "next/navigation";
import { SESSION_SECTIONS } from "@/features/sessions/sections";

export const instant = false;

/** `/sessions/[id]` opens the first tab. */
export default async function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  const { id } = await params;
  redirect(`/sessions/${id}/${SESSION_SECTIONS[0].segment}`);
}
