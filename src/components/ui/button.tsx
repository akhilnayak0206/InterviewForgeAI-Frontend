import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { Spinner } from "./spinner";

// "primary" = the main action. "secondary" = the alternative next to it. "ghost" = quiet control for nav bars.
// "danger" = confirms something that cannot be undone.
const variantClasses = {
  primary:
    "rounded-control border border-transparent bg-brand px-md py-sm text-sm font-medium text-brand-foreground enabled:hover:opacity-90",
  secondary:
    "rounded-control border border-field bg-surface px-md py-sm text-sm font-medium text-foreground enabled:hover:bg-background",
  danger:
    "rounded-control border border-transparent bg-danger px-md py-sm text-sm font-medium text-danger-foreground enabled:hover:opacity-90",
  ghost: "flex items-center gap-sm rounded-control px-sm py-xs text-sm text-foreground hover:bg-background",
} as const;

export type ButtonVariant = keyof typeof variantClasses;

type Common = { variant?: ButtonVariant; className?: string; children: ReactNode };

/** `loading` disables the button and shows a spinner over the label, so the width does not jump. */
export function Button({
  variant = "primary",
  loading = false,
  disabled,
  className = "",
  children,
  ...rest
}: Common & ComponentProps<"button"> & { loading?: boolean }) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={`relative disabled:cursor-not-allowed ${loading ? "" : "disabled:opacity-60"} ${variantClasses[variant]} ${className}`}
    >
      {loading ? (
        <>
          {/* Invisible but still the accessible name. */}
          <span className="opacity-0">{children}</span>
          <span className="absolute inset-0 flex items-center justify-center">
            <Spinner label={null} className="size-4" />
          </span>
        </>
      ) : (
        children
      )}
    </button>
  );
}

export function ButtonLink({
  href,
  variant = "primary",
  className = "",
  children,
}: Common & { href: string }) {
  return (
    <Link href={href} className={`${variantClasses[variant]} ${className}`}>
      {children}
    </Link>
  );
}
