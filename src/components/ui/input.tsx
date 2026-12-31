import { useId, type ComponentProps } from "react";

type InputProps = ComponentProps<"input"> & {
  /** Always visible: a placeholder is not a label. */
  label: string;
  /** Shown under the field and announced with it. Also marks the field invalid. */
  error?: string;
};

export function Input({ label, error, id, className = "", "aria-describedby": describedBy, ...rest }: InputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;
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
        aria-describedby={[describedBy, error && errorId].filter(Boolean).join(" ") || undefined}
        className={`rounded-control border bg-surface px-sm py-sm text-sm placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-60 ${error ? "border-danger" : "border-field"}`}
      />
      {error && (
        <p id={errorId} className="text-sm text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
