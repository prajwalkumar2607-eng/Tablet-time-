"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { acceptInvitation } from "@/app/family/actions";

export function AutoAcceptInvitation({ token, locale = "en" }: { token: string; locale?: string }) {
  const started = useRef(false);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const form = new FormData();
    form.set("token", token);
    startTransition(() => {
      void acceptInvitation(form).catch(() => setFailed(true));
    });
  }, [token]);

  return <>
    <p role="status">{pending ? (locale === "hi" ? "आपको परिवार की देखभाल योजना से जोड़ा जा रहा है…" : "Joining your family care space…") : (locale === "hi" ? "आपको परिवार के डैशबोर्ड पर भेजा जा रहा है…" : "Taking you to the family dashboard…")}</p>
    {failed && <form action={acceptInvitation}><input type="hidden" name="token" value={token}/><button className="action-button">{locale === "hi" ? "फिर कोशिश करें" : "Try again"}</button></form>}
  </>;
}
