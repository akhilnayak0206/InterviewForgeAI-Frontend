import Link from "next/link";

// Rendered inside the root layout for any unmatched URL. No nav bar.
export default function NotFound() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-sm px-md py-xl text-center">
      <p className="text-sm font-medium text-brand">404</p>
      <h1 className="text-2xl font-semibold tracking-tight">Page not found</h1>
      <p className="text-sm text-muted">
        The page you&apos;re looking for doesn&apos;t exist or has moved.
      </p>
      <Link
        href="/"
        className="mt-md rounded-control bg-brand px-md py-sm text-sm font-medium text-brand-foreground"
      >
        Back to dashboard
      </Link>
    </div>
  );
}
