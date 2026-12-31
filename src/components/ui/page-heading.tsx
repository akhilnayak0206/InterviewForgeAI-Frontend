"use client";

import { useEffect, useRef, type ReactNode } from "react";

let last: { heading: HTMLElement | null; path: string } | undefined;

/**
 * The `<h1>` of a page. After moving to the page it gets the focus, unless something visible has it. Otherwise
 * keyboard and screen-reader users would start again at the top, because the link they used is gone.
 */
export function PageHeading({ children, id, className = "" }: { children: ReactNode; id?: string; className?: string }) {
  const ref = useRef<HTMLHeadingElement>(null);

  // Also runs when Next.js shows a page again that it had kept alive.
  useEffect(() => {
    const heading = ref.current;
    const path = window.location.pathname;
    const before = last;
    last = { heading, path };
    // Not on the first page after loading, and not for the second run in Strict Mode.
    if (!before || (before.heading === heading && before.path === path)) return;
    // A dialog left open on the page before is out of sight, but still blocks this one.
    for (const dialog of document.querySelectorAll<HTMLDialogElement>("dialog:modal")) {
      if (!dialog.checkVisibility()) dialog.close();
    }
    const focused = document.activeElement;
    if (!focused || focused === document.body || !focused.checkVisibility()) heading?.focus({ preventScroll: true });
  }, []);

  return (
    <h1 ref={ref} id={id} tabIndex={-1} className={`font-semibold ${className || "text-2xl tracking-tight"}`}>
      {children}
    </h1>
  );
}
