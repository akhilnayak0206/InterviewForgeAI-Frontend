export const metadata = {
  title: "Dashboard · InterviewForge",
};

// Empty dashboard placeholder. Session list arrives in Epic 2.
export default function DashboardPage() {
  return (
    <section aria-labelledby="dashboard-heading" className="flex flex-col gap-lg">
      <h1 id="dashboard-heading" className="text-2xl font-semibold tracking-tight">
        Dashboard
      </h1>
      <div className="flex flex-col items-center gap-xs rounded-card border border-dashed border-border bg-surface px-md py-xl text-center">
        <p className="font-medium">No interview sessions yet</p>
        <p className="text-sm text-muted">Sessions you create will appear here.</p>
      </div>
    </section>
  );
}
