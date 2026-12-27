import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeFetch, jsonResponse } from "@/lib/api/testing";

/** Minimal browser: Map-backed localStorage plus an EventTarget for `storage` events. */
function stubWindow() {
  const data = new Map<string, string>();
  const target = Object.assign(new EventTarget(), {
    localStorage: {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
      removeItem: (key: string) => void data.delete(key),
    },
  });
  vi.stubGlobal("window", target);
  return { data, target };
}

const storageEvent = (key: string | null) => Object.assign(new Event("storage"), { key });

describe("tokenStore", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("stores, clears and notifies", async () => {
    stubWindow();
    const { tokenStore } = await import("./tokenStore");
    const listener = vi.fn();
    const unsubscribe = tokenStore.subscribe(listener);
    tokenStore.set("abc");
    expect(tokenStore.get()).toBe("abc");
    tokenStore.clear();
    expect(tokenStore.get()).toBeNull();
    expect(listener).toHaveBeenCalledTimes(2);
    unsubscribe();
    tokenStore.set("def");
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("tells expiry apart from logout, and a late 401 after logout does not count as expiry", async () => {
    stubWindow();
    const { tokenStore } = await import("./tokenStore");
    tokenStore.set("abc");
    tokenStore.clear({ expired: true });
    tokenStore.clear(); // a second clear must not erase the reason
    expect(tokenStore.wasExpired()).toBe(true);
    tokenStore.set("def");
    tokenStore.clear();
    tokenStore.clear({ expired: true });
    expect(tokenStore.wasExpired()).toBe(false);
  });

  it("notifies on changes from another tab, for our key only", async () => {
    const { target } = stubWindow();
    const { tokenStore, TOKEN_KEY } = await import("./tokenStore");
    const listener = vi.fn();
    tokenStore.subscribe(listener);
    target.dispatchEvent(storageEvent("something-else"));
    expect(listener).not.toHaveBeenCalled();
    target.dispatchEvent(storageEvent(TOKEN_KEY));
    target.dispatchEvent(storageEvent(null));
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("reads as signed out when storage is blocked", async () => {
    vi.stubGlobal("window", {
      get localStorage() {
        throw new Error("blocked");
      },
    });
    const { tokenStore } = await import("./tokenStore");
    expect(tokenStore.get()).toBeNull();
  });

  it("a 401 from any app call clears the token", async () => {
    stubWindow();
    vi.stubEnv("NEXT_PUBLIC_API_URL", "http://api.test/api/v1");
    vi.stubGlobal("fetch", fakeFetch(() => jsonResponse({ detail: "Not authenticated" }, 401)).fetch);
    const { tokenStore } = await import("./tokenStore");
    const { getApiClient } = await import("@/lib/api");
    tokenStore.set("stale");
    await expect(getApiClient().request({ path: "/sessions/" })).rejects.toMatchObject({ status: 401 });
    expect(tokenStore.get()).toBeNull();
    expect(tokenStore.wasExpired()).toBe(true);
  });
});
