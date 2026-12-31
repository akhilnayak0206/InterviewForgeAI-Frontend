"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError } from "./FormError";
import { logIn } from "./logIn";
import { useNewAccount } from "./NewAccount";
import { useFieldErrors } from "./useFieldErrors";

const LOGIN_KEY = ["auth", "login"];

export function LoginForm() {
  const { email } = useNewAccount();
  // Next keeps a page you left alive. The key starts it afresh when there is an email to fill in.
  return <Form key={email} defaultEmail={email} />;
}

function Form({ defaultEmail }: { defaultEmail: string }) {
  const queryClient = useQueryClient();
  const login = useMutation({ mutationKey: LOGIN_KEY, mutationFn: logIn });
  const { errors, show, clear } = useFieldErrors<"email" | "password">();

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // A fast double click lands before the button is drawn as disabled.
    if (queryClient.isMutating({ mutationKey: LOGIN_KEY })) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email"));
    const password = String(data.get("password"));

    login.reset();
    if (!email.trim() || !password) {
      show(form, {
        email: email.trim() ? undefined : "Enter your email.",
        password: password ? undefined : "Enter your password.",
      });
      return;
    }
    login.mutate({ email, password });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-md">
      <FormError error={login.error} />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        defaultValue={defaultEmail}
        error={errors.email}
        onChange={() => clear("email")}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="current-password"
        required
        error={errors.password}
        onChange={() => clear("password")}
      />
      <Button type="submit" loading={login.isPending}>
        Log in
      </Button>
    </form>
  );
}
