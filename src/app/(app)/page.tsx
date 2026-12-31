import { Dashboard } from "@/features/sessions/Dashboard";

export const metadata = {
  title: "Dashboard · InterviewForge",
};

// AuthGuard hides this page until the user is known, so there is nothing to validate at build time.
export const instant = false;

export default function DashboardPage() {
  return <Dashboard />;
}
