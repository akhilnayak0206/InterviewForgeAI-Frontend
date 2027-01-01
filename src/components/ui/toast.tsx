"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

const TOAST_MS = 5000;

type Toast = { id: number; kind: "success" | "error"; message: string };
type ToastApi = { success: (message: string) => void; error: (message: string) => void };

const ToastContext = createContext<ToastApi | null>(null);

/** `const toast = useToast(); toast.success("Saved");` */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>");
  return api;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const api = useMemo<ToastApi>(() => {
    const add = (kind: Toast["kind"], message: string) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { id, kind, message }]);
    };
    return { success: (message) => add("success", message), error: (message) => add("error", message) };
  }, []);

  const dismiss = useCallback((id: number) => setToasts((current) => current.filter((toast) => toast.id !== id)), []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {/* Always rendered, because screen readers only announce changes inside an existing live region. */}
      {/* At the top: at the bottom it covered the Send button of the chat on phones. */}
      <div
        role="status"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-md top-md z-50 flex flex-col items-center gap-sm sm:items-end"
      >
        {toasts.map((toast) => (
          <ToastItem key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

function ToastItem({ toast, onDismiss }: { toast: Toast; onDismiss: (id: number) => void }) {
  const { id, kind, message } = toast;
  useEffect(() => {
    const timer = setTimeout(() => onDismiss(id), TOAST_MS);
    return () => clearTimeout(timer);
  }, [id, onDismiss]);

  const isError = kind === "error";
  return (
    <div
      className={`flex w-full max-w-card items-start gap-sm rounded-card border bg-surface p-md text-sm shadow-lg ${isError ? "border-danger" : "border-field"}`}
    >
      <span aria-hidden="true" className={`font-semibold ${isError ? "text-danger" : "text-brand"}`}>
        {isError ? "!" : "✓"}
      </span>
      <p className="min-w-0 break-words">
        {isError && <span className="sr-only">Error: </span>}
        {message}
      </p>
    </div>
  );
}
