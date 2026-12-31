import { Suspense } from "react";
import { SessionLoading, SessionView } from "@/features/sessions/SessionView";

// SessionView replaces this with the session's own title once it has loaded. Tabs must not set their own.
export const metadata = {
  title: "Session · InterviewForge",
};

// AuthGuard hides these pages until the user is known, so there is nothing to validate at build time.
export const instant = false;

export default function SessionLayout({ children, params }: LayoutProps<"/sessions/[id]">) {
  return (
    <Suspense fallback={<SessionLoading />}>
      {params.then(({ id }) => (
        <SessionView id={id}>{children}</SessionView>
      ))}
    </Suspense>
  );
}
