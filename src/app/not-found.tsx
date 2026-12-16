import { ButtonLink } from "@/components/ui/button";

// Rendered inside the root layout for any unmatched URL. No nav bar.
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-sm px-md py-xl text-center">
      <p className="text-sm font-medium text-brand">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted">
        The page you&apos;re looking for doesn&apos;t exist or has moved.
      </p>
      <ButtonLink href="/" className="mt-md">
        Back to dashboard
      </ButtonLink>
    </div>
  );
}
