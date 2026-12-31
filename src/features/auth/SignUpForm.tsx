"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition, type SubmitEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError } from "./FormError";
import { useNewAccount } from "./NewAccount";
import { EMAIL_INVALID, EMAIL_TAKEN, PASSWORD_SHORT, rejectedFields, signUp, type SignUpField } from "./signUp";
import { useFieldErrors } from "./useFieldErrors";

const SIGNUP_KEY = ["auth", "signup"];

export function SignUpForm() {
  const { email } = useNewAccount();
  // Next keeps a page you left alive. The key empties this form once its account exists.
  return <Form key={email} />;
}

function Form() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { setEmail } = useNewAccount();
  const [leaving, startLeaving] = useTransition();
  const { errors, show, clear } = useFieldErrors<SignUpField>();
  const signup = useMutation({
    mutationKey: SIGNUP_KEY,
    mutationFn: signUp,
    onSuccess({ loggedIn }, { email }) {
      // When logged in, GuestOnly moves on to the dashboard.
      if (loggedIn) return;
      startLeaving(() => {
        setEmail(email.trim());
        router.push("/login");
      });
    },
  });

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // A fast double click lands before the button is drawn as disabled.
    if (leaving || queryClient.isMutating({ mutationKey: SIGNUP_KEY })) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name"));
    const email = String(data.get("email"));
    const password = String(data.get("password"));
    const emailInput = form.elements.namedItem("email") as HTMLInputElement;

    signup.reset();
    const invalid = {
      email: !email.trim() ? "Enter your email." : emailInput.validity.valid ? undefined : EMAIL_INVALID,
      password: !password ? "Enter a password." : password.length < 8 ? PASSWORD_SHORT : undefined,
    };
    if (invalid.email || invalid.password) {
      show(form, invalid);
      return;
    }
    signup.mutate(
      { name, email, password },
      { onError: (error) => show(form, rejectedFields(error) ?? {}) },
    );
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-md">
      <FormError error={rejectedFields(signup.error) ? null : signup.error} />
      <Input
        label="Name (optional)"
        name="name"
        autoComplete="name"
        maxLength={256}
        error={errors.full_name}
        onChange={() => clear("full_name")}
      />
      <Input
        label="Email"
        name="email"
        type="email"
        autoComplete="username"
        required
        error={
          errors.email === EMAIL_TAKEN ? (
            <>
              {EMAIL_TAKEN}{" "}
              <Link href="/login" className="font-medium whitespace-nowrap underline">
                Log in instead
              </Link>
            </>
          ) : (
            errors.email
          )
        }
        onChange={() => clear("email")}
      />
      <Input
        label="Password"
        name="password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters"
        error={errors.password}
        onChange={() => clear("password")}
      />
      <Button type="submit" loading={signup.isPending || leaving}>
        Sign up
      </Button>
    </form>
  );
}
