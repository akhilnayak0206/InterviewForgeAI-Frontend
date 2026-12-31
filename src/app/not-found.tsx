import { ButtonLink } from "@/components/ui/button";
import { PageHeading } from "@/components/ui/page-heading";

export const metadata = {
  title: "Page not found · InterviewForge",
};

// Rendered inside the root layout for any unmatched URL. No nav bar.
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-sm px-md py-xl text-center">
      <p className="text-sm font-medium text-brand">404</p>
      <PageHeading>Page not found</PageHeading>
      <p className="text-sm text-muted">
        The page you&apos;re looking for doesn&apos;t exist or has moved.
      </p>
      <ButtonLink href="/" className="mt-md">
        Back to dashboard
      </ButtonLink>
    </div>
  );
}
