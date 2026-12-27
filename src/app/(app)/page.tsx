import { EmptyState } from "@/components/ui/empty-state";

export const metadata = {
  title: "Dashboard · InterviewForge",
};

// AuthGuard hides this page until the user is known, so there is nothing to validate at build time.
export const instant = false;

// Empty dashboard placeholder. Session list arrives in Epic 2.
export default function DashboardPage() {
  return (
    <section aria-labelledby="dashboard-heading" className="flex flex-col gap-lg">
      <h1 id="dashboard-heading" className="text-2xl font-semibold tracking-tight">
        Dashboard
      </h1>
      <EmptyState
        title="No interview sessions yet"
        description="Sessions you create will appear here."
      />
    </section>
  );
}
