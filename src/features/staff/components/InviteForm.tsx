"use client";

import Link from "next/link";
import { useActionState } from "react";

import { Alert, Button, Checkbox, Input } from "@/components/ui";
import { initialFormState } from "@/lib/validation/result";

import { acceptInvitation } from "../invite-actions";

export function InviteForm({ token, email }: { token: string; email: string }) {
  const [state, action, pending] = useActionState(acceptInvitation, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.formError && <Alert tone="error">{state.formError}</Alert>}
      <Input
        id="email"
        name="shown_email"
        label="Email"
        type="email"
        autoComplete="username"
        readOnly
        value={email}
        hint="You sign in with this email."
      />
      <Input
        id="password"
        label="Choose a password"
        type="password"
        autoComplete="new-password"
        required
        hint="At least 8 characters, with letters and numbers."
        error={state.fieldErrors.password?.[0]}
      />
      <Checkbox
        id="terms"
        label={
          <>
            I agree to the{" "}
            <Link href="/legal/terms" target="_blank" className="text-brand-700 underline">
              terms of service
            </Link>{" "}
            and{" "}
            <Link href="/legal/privacy" target="_blank" className="text-brand-700 underline">
              privacy policy
            </Link>
          </>
        }
        error={state.fieldErrors.terms?.[0]}
      />
      <Button type="submit" className="w-full" loading={pending}>
        Create my account
      </Button>
    </form>
  );
}
