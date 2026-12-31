import { useId, type ComponentProps, type ReactNode } from "react";

type InputProps = ComponentProps<"input"> & {
  /** Always visible: a placeholder is not a label. */
  label: string;
  /** A rule to know before typing. Shown under the field and announced with it. */
  hint?: string;
  /** Shown under the field and announced with it. Also marks the field invalid. */
  error?: ReactNode;
};

export function Input({
  label,
  hint,
  error,
  id,
  className = "",
  "aria-describedby": describedBy,
  ...rest
}: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  return (
    <div className={`flex flex-col gap-xs ${className}`}>
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      <input
        {...rest}
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={[describedBy, hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined}
        className={`rounded-control border bg-surface px-sm py-sm text-sm placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-60 ${error ? "border-danger" : "border-field"}`}
      />
      {hint && (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
