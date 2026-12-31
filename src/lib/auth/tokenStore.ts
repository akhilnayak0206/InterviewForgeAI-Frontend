/** localStorage key for the login token. Must match TOKEN_KEY in e2e/fixtures.ts. */
export const TOKEN_KEY = "interviewforge.token";

const listeners = new Set<() => void>();
let expired = false;

function notify() {
  listeners.forEach((listener) => listener());
}

function get(): string | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY);
  } catch {
    return null; // storage blocked by the browser
  }
}

/** The only module that touches localStorage. Everything else reads the token through here. */
export const tokenStore = {
  get,
  set(token: string) {
    window.localStorage.setItem(TOKEN_KEY, token);
    expired = false;
    notify();
  },
  /** Pass `expired` when the server rejected the token, so the login page can say why. No-op when signed out. */
  clear(options: { expired?: boolean } = {}) {
    if (get() === null) return;
    window.localStorage.removeItem(TOKEN_KEY);
    expired = options.expired ?? false;
    notify();
  },
  /** True when the last sign-out was the server rejecting the token, not the user logging out. */
  wasExpired: () => expired,
  /** Also fires when another tab signs in or out. */
  subscribe(listener: () => void): () => void {
    const onStorage = (event: StorageEvent) => {
      if (event.key === TOKEN_KEY || event.key === null) listener();
    };
    listeners.add(listener);
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  },
};
