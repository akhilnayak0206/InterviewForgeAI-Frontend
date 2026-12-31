import { useId, type ComponentProps, type ReactNode } from "react";

type FieldProps = {
  /** Always visible: a placeholder is not a label. */
  label: string;
  /** A rule to know before typing. Shown under the field and announced with it. */
  hint?: string;
  /** Shown under the field and announced with it. Also marks the field invalid. */
  error?: ReactNode;
};

type ControlProps = { id: string; className: string; "aria-invalid"?: true; "aria-describedby"?: string };

/** Label, hint and error around one control. `className` is for the whole field. */
function Field({
  label,
  hint,
  error,
  id,
  className = "",
  "aria-describedby": describedBy,
  children,
}: FieldProps & {
  id?: string;
  className?: string;
  "aria-describedby"?: string;
  children: (control: ControlProps) => ReactNode;
}) {
  const autoId = useId();
  const inputId = id ?? autoId;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  return (
    <div className={`flex flex-col gap-xs ${className}`}>
      <label htmlFor={inputId} className="text-sm font-medium">
        {label}
      </label>
      {children({
        id: inputId,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": [describedBy, hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined,
        className: `rounded-control border bg-surface px-sm py-sm text-sm placeholder:text-muted disabled:cursor-not-allowed disabled:opacity-60 ${error ? "border-danger" : "border-field"}`,
      })}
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

export function Input({
  label,
  hint,
  error,
  id,
  className,
  "aria-describedby": describedBy,
  ...rest
}: FieldProps & ComponentProps<"input">) {
  return (
    <Field {...{ label, hint, error, id, className }} aria-describedby={describedBy}>
      {(control) => <input {...rest} {...control} />}
    </Field>
  );
}

export function Textarea({
  label,
  hint,
  error,
  id,
  className,
  "aria-describedby": describedBy,
  ...rest
}: FieldProps & ComponentProps<"textarea">) {
  return (
    <Field {...{ label, hint, error, id, className }} aria-describedby={describedBy}>
      {(control) => <textarea {...rest} {...control} />}
    </Field>
  );
}

export function Select({
  label,
  hint,
  error,
  id,
  className,
  "aria-describedby": describedBy,
  ...rest
}: FieldProps & ComponentProps<"select">) {
  return (
    <Field {...{ label, hint, error, id, className }} aria-describedby={describedBy}>
      {(control) => <select {...rest} {...control} className={`${control.className} w-full dark:scheme-dark`} />}
    </Field>
  );
}
