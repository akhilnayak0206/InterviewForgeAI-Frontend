import { Suspense } from "react";
import { ExpiredNotice } from "@/features/auth/ExpiredNotice";

export const metadata = {
  title: "Log in · InterviewForge",
};

// Placeholder. The real form arrives in Epic 1.
export default function LoginPage() {
  return (
    <section className="flex flex-col gap-sm">
      <h1 className="text-xl font-semibold">Log in</h1>
      <Suspense>
        <ExpiredNotice />
      </Suspense>
      <p className="text-sm text-muted">The login form arrives in Epic 1.</p>
    </section>
  );
}
