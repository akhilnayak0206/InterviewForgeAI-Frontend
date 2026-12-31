"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from "react";
import { getApiClient } from "@/lib/api";
import { me } from "@/lib/api/auth";
import type { User } from "@/lib/api/types";
import { tokenStore } from "./tokenStore";

export type Auth = {
  /** `error`: there is a token but the user could not be loaded (backend down). Not signed out: `retry()` it. */
  status: "loading" | "signedIn" | "signedOut" | "error";
  user: User | null;
  error: Error | null;
  retry: () => void;
  logout: () => void;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  // undefined on the server and during hydration: the token is only known in the browser.
  const token = useSyncExternalStore<string | null | undefined>(tokenStore.subscribe, tokenStore.get, () => undefined);

  const { data, error, refetch } = useQuery({
    queryKey: ["auth", "me", token],
    queryFn: () => me(getApiClient()),
    enabled: Boolean(token),
  });

  // Signed out (here, in another tab, or by a 401): drop everything cached for that user.
  useEffect(() => {
    if (token === null) queryClient.clear();
  }, [token, queryClient]);

  const auth = useMemo<Auth>(() => {
    const user = (token && data) || null;
    return {
      status: token === null ? "signedOut" : user ? "signedIn" : token && error ? "error" : "loading",
      user,
      error: token ? error : null,
      retry: () => void refetch(),
      logout: () => tokenStore.clear(),
    };
  }, [token, data, error, refetch]);

  return <AuthContext value={auth}>{children}</AuthContext>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
