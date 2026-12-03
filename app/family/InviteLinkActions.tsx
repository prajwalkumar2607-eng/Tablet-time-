"use client";

import { useState } from "react";

export function InviteLinkActions({ url, locale = "en" }: { url: string; locale?: string }) {
  const [message, setMessage] = useState("");
  const hi = locale === "hi";

  async function share() {
    setMessage("");
    try {
      if (navigator.share) {
        await navigator.share({ title: "Tablet Time family invitation", text: hi ? "Tablet Time परिवार में जुड़ें" : "Join our Tablet Time family care space", url });
        setMessage(hi ? "आमंत्रण लिंक साझा किया गया।" : "Invitation link shared.");
        return;
      }
      await navigator.clipboard.writeText(url);
      setMessage(hi ? "लिंक कॉपी हुआ। अब इसे परिवार को भेजें।" : "Link copied. Send it to your family member.");
    } catch {
      setMessage(hi ? "लिंक नीचे से कॉपी करके भेजें।" : "Copy the link below and send it to your family member.");
    }
  }

  return <div className="invite-link-actions"><button className="action-button" type="button" onClick={share}>{hi ? "परिवार को आमंत्रण लिंक भेजें" : "Share invitation link"}</button><p role="status" aria-live="polite">{message}</p></div>;
}
