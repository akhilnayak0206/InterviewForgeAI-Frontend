import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

// "primary" = filled call to action. "ghost" = quiet control for nav bars.
const variantClasses = {
  primary: "rounded-control bg-brand px-md py-sm text-sm font-medium text-brand-foreground",
  ghost: "flex items-center gap-sm rounded-control px-sm py-xs text-sm text-foreground hover:bg-background",
} as const;

export type ButtonVariant = keyof typeof variantClasses;

type Common = { variant?: ButtonVariant; className?: string; children: ReactNode };

export function Button({
  variant = "primary",
  className = "",
  children,
  ...rest
}: Common & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" className={`${variantClasses[variant]} ${className}`} {...rest}>
      {children}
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
