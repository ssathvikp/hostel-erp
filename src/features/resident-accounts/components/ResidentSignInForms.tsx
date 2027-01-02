"use client";

import { useActionState, useState } from "react";

import { Alert, Button, Checkbox, Input } from "@/components/ui";
import { tError } from "@/features/resident-home/i18n";
import { useT } from "@/features/resident-home/i18n/client";
import { initialFormState } from "@/lib/validation/result";

import { changePassword, finishSetup, signInResident, signOutResident } from "../home-actions";

/** One box shows every password on the form. */
function useShown() {
  const t = useT();
  const [shown, setShown] = useState(false);
  return {
    type: shown ? "text" : "password",
    box: (
      <Checkbox
        id="show-password"
        label={t("Show password")}
        checked={shown}
        onChange={(event) => setShown(event.currentTarget.checked)}
      />
    ),
  };
}

const typedName = { autoCapitalize: "none", autoCorrect: "off", spellCheck: false } as const;

export function ResidentSignInForm() {
  const t = useT();
  const shown = useShown();
  const [state, action, pending] = useActionState(signInResident, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      <Input
        id="username"
        label={t("Username")}
        autoComplete="username"
        {...typedName}
        required
        defaultValue={state.values?.username}
        hint={t("Like arjun-nair-103-a. The hostel office can tell you yours.")}
        error={tError(t, state.fieldErrors.username?.[0])}
      />
      <Input
        id="password"
        label={t("Password")}
        type={shown.type}
        autoComplete="current-password"
        {...typedName}
        required
        error={tError(t, state.fieldErrors.password?.[0])}
      />
      {shown.box}
      <Button type="submit" loading={pending} className="w-full">
        {t("Sign in")}
      </Button>
    </form>
  );
}

const useRules = () => {
  const t = useT();
  return t("At least 8 characters. Not your name, your username or only numbers.");
};

/** Behind the one-time link: the first password, or a new one. */
export function SetupForm({ setup, username }: { setup: string; username: string }) {
  const t = useT();
  const rules = useRules();
  const shown = useShown();
  const [state, action, pending] = useActionState(finishSetup, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="setup" value={setup} />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      {/* Also tells the phone's password manager what to save. */}
      <Input
        id="username"
        label={t("Your username")}
        autoComplete="username"
        readOnly
        value={username}
        className="bg-slate-50 font-mono"
        hint={t("Write it down. You need it to sign in.")}
      />
      <Input
        id="password"
        label={t("Choose a password")}
        type={shown.type}
        autoComplete="new-password"
        {...typedName}
        required
        hint={rules}
        error={tError(t, state.fieldErrors.password?.[0])}
      />
      {shown.box}
      <Button type="submit" loading={pending} className="w-full">
        {t("Save password and open my page")}
      </Button>
    </form>
  );
}

/** On their own page. `askCurrent` when they signed in rather than used the link. */
export function PasswordForm({
  token,
  username,
  askCurrent,
}: {
  token: string;
  username: string;
  askCurrent: boolean;
}) {
  const t = useT();
  const rules = useRules();
  const shown = useShown();
  const [state, action, pending] = useActionState(changePassword, initialFormState);
  return (
    <form key={state.id} action={action} noValidate className="space-y-4">
      <input type="hidden" name="token" value={token} />
      <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
      {state.formError && <Alert tone="error">{t(state.formError)}</Alert>}
      {state.status === "success" && <Alert tone="success">{t(state.message ?? "")}</Alert>}
      {askCurrent && (
        <Input
          id="current"
          label={t("Present password")}
          type={shown.type}
          autoComplete="current-password"
          {...typedName}
          required
          error={tError(t, state.fieldErrors.current?.[0])}
        />
      )}
      <Input
        id="password"
        label={t("New password")}
        type={shown.type}
        autoComplete="new-password"
        {...typedName}
        required
        hint={rules}
        error={tError(t, state.fieldErrors.password?.[0])}
      />
      {shown.box}
      <Button type="submit" loading={pending} className="w-full">
        {t("Save password")}
      </Button>
    </form>
  );
}

export function SignOutButton() {
  const t = useT();
  const [, action, pending] = useActionState(signOutResident, undefined);
  return (
    <form action={action}>
      <Button type="submit" variant="secondary" loading={pending} className="w-full">
        {t("Sign out")}
      </Button>
    </form>
  );
}
