"use client";

import { createContext, useContext, useState, type ReactNode } from "react";

type NewAccount = { email: string; setEmail: (email: string) => void };

const NewAccountContext = createContext<NewAccount | null>(null);

/**
 * Carries the email of an account that was created but could not be logged in, from /signup to /login.
 * In memory only: never in the URL or browser storage. Lives inside GuestOnly, so logging in forgets it.
 */
export function NewAccountProvider({ children }: { children: ReactNode }) {
  const [email, setEmail] = useState("");
  return <NewAccountContext value={{ email, setEmail }}>{children}</NewAccountContext>;
}

export function useNewAccount(): NewAccount {
  const account = useContext(NewAccountContext);
  if (!account) throw new Error("useNewAccount must be used inside NewAccountProvider");
  return account;
}
