import { Suspense } from "react";
import { SessionLoading, SessionView } from "@/features/sessions/SessionView";

// SessionView replaces this with the session's own title once it has loaded.
export const metadata = {
  title: "Session · InterviewForge",
};

// AuthGuard hides this page until the user is known, so there is nothing to validate at build time.
export const instant = false;

export default function SessionPage({ params }: PageProps<"/sessions/[id]">) {
  return (
    <Suspense fallback={<SessionLoading />}>
      {params.then(({ id }) => (
        <SessionView id={id} />
      ))}
    </Suspense>
  );
}
