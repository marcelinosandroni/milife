"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useT } from "@/lib/i18n/client";
import type { TranslationKey } from "@/lib/i18n/dictionary";
import { DEFAULT_AFTER_LOGIN } from "@/shared/server/route-guard";
import { Button } from "@/shared/ui";
import {
  type LoginActionError,
  type LoginActionState,
  requestMagicLinkAction,
} from "../actions";

const initialState: LoginActionState = { status: "idle" };

export type LoginNotice = LoginActionError | "invalid_link";

const ERROR_KEYS: Record<LoginNotice, TranslationKey> = {
  invalid_email: "auth.invalidEmail",
  not_allowed: "auth.notAllowed",
  send_failed: "auth.sendFailed",
  invalid_link: "auth.invalidLink",
};

export function LoginForm({
  nextPath = DEFAULT_AFTER_LOGIN,
  initialError = null,
}: {
  nextPath?: string;
  initialError?: LoginNotice | null;
}) {
  const [state, formAction] = useActionState(requestMagicLinkAction, initialState);
  const t = useT();

  const error: LoginNotice | null =
    state.status === "error"
      ? state.error
      : state.status === "idle"
        ? initialError
        : null;

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="next" value={nextPath} />

      <div>
        <label htmlFor="email" className="field-label">
          {t("auth.email")}
        </label>
        <input
          id="email"
          name="email"
          type="email"
          required
          autoComplete="email"
          inputMode="email"
          className="field"
          placeholder={t("auth.emailPlaceholder")}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "login-error" : undefined}
        />
      </div>

      {error ? (
        <p id="login-error" role="alert" className="text-body-sm text-error">
          {t(ERROR_KEYS[error])}
        </p>
      ) : null}

      {state.status === "sent" ? (
        <p role="status" className="text-body-sm text-primary">
          {t("auth.checkEmail")}
        </p>
      ) : null}

      <SubmitButton />
    </form>
  );
}

function SubmitButton() {
  const { pending } = useFormStatus();
  const t = useT();

  return (
    <Button type="submit" size="lg" disabled={pending} aria-busy={pending}>
      {pending ? t("auth.sending") : t("auth.magicLink")}
    </Button>
  );
}
