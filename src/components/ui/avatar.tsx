// Round initial badge. Decorative: the surrounding control carries the accessible name.
export function Avatar({ initial }: { initial: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex shrink-0 size-7 items-center justify-center rounded-full bg-brand text-xs font-semibold text-brand-foreground"
    >
      {initial}
    </span>
  );
}
