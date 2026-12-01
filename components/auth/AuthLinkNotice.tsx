"use client";

import { useEffect } from "react";
import { useToast } from "@/components/shared/useToast";
import {
  PASSWORD_RESET_EXPIRED_MESSAGE,
  PASSWORD_RESET_SUCCESS_MESSAGE,
} from "@/lib/auth/password-reset-copy";

export function AuthLinkNotice({ reset }: { reset?: string }) {
  const toast = useToast();

  useEffect(() => {
    if (reset === "success") toast.success(PASSWORD_RESET_SUCCESS_MESSAGE);
  }, [reset, toast]);

  const message =
    reset === "success"
      ? PASSWORD_RESET_SUCCESS_MESSAGE
      : reset === "expired"
        ? PASSWORD_RESET_EXPIRED_MESSAGE
        : null;
  if (!message) return null;

  const success = reset === "success";
  return (
    <p
      role={success ? "status" : "alert"}
      className={`rounded-control border px-3 py-2 text-xs ${
        success
          ? "border-ok/30 bg-ok/10 text-ok"
          : "border-danger/30 bg-danger/10 text-danger"
      }`}
    >
      {message}
    </p>
  );
}
