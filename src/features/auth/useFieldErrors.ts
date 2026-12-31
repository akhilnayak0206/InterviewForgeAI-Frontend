import { useState } from "react";
import { flushSync } from "react-dom";

/** One message per field name. `show` also moves focus to the first invalid field of the form. */
export function useFieldErrors<Field extends string>() {
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  return {
    errors,
    show(form: HTMLFormElement, next: Partial<Record<Field, string>>) {
      // Render first, so a screen reader hears the message together with the focused field.
      flushSync(() => setErrors(next));
      form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
    },
    clear: (field: Field) => setErrors((current) => ({ ...current, [field]: undefined })),
  };
}
