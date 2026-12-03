"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import type { Locale } from "@/lib/i18n";
import type { ActivityItem } from "@/lib/activity";
import { tr } from "@/lib/translations";
import { loadMoreActivity } from "./activityActions";

type Filter = "all" | "medicines" | "doses" | "appointments" | "records" | "sharing" | "contacts";
type TimelineEvent = ActivityItem;

function eventFilter(type: string): Filter {
  if (type.startsWith("medicine_")) return "medicines";
  if (type.startsWith("dose_") || type === "stock_adjusted") return "doses";
  if (type.startsWith("appointment_")) return "appointments";
  if (type.startsWith("record_")) return "records";
  if (type.startsWith("emergency_contact_")) return "contacts";
  return "sharing";
}

function message(event: TimelineEvent, locale: Locale) {
  const hi = locale === "hi";
  const medicine = event.medicine_name ? ` · ${event.medicine_name}` : "";
  const appointment = event.appointment_title ? ` · ${event.appointment_title}` : "";
  switch (event.event_type) {
    case "medicine_added": return hi ? `दवा देखभाल योजना में जोड़ी गई${medicine}` : `Medicine added to the care plan${medicine}`;
    case "medicine_updated": return hi ? `दवा की जानकारी बदली गई${medicine}` : `Medicine details updated${medicine}`;
    case "medicine_removed": return hi ? `दवा देखभाल योजना से हटाई गई${medicine}` : `Medicine removed from the care plan${medicine}`;
    case "dose_reported_taken": return hi ? `खुराक लेने की रिपोर्ट दर्ज की गई${medicine}` : `Dose reported as taken${medicine}`;
    case "dose_reported_not_taken": return hi ? `खुराक न लेने की रिपोर्ट दर्ज की गई${medicine}` : `Dose reported as not taken${medicine}`;
    case "dose_report_corrected": return hi ? `खुराक रिपोर्ट में सुधार किया गया${medicine}` : `Dose report corrected${medicine}`;
    case "stock_adjusted": return hi ? `स्टॉक में बदलाव${medicine}${event.delta === null ? "" : ` · ${event.delta > 0 ? "+" : ""}${event.delta}`}` : `Medicine stock adjusted${medicine}${event.delta === null ? "" : ` · ${event.delta > 0 ? "+" : ""}${event.delta}`}`;
    case "appointment_created": return hi ? `अपॉइंटमेंट जोड़ा गया${appointment}` : `Appointment added${appointment}`;
    case "appointment_completed": return hi ? `अपॉइंटमेंट पूरा हुआ${appointment}` : `Appointment marked complete${appointment}`;
    case "appointment_cancelled": return hi ? `अपॉइंटमेंट रद्द किया गया${appointment}` : `Appointment cancelled${appointment}`;
    case "record_uploaded": return hi ? "चिकित्सा रिकॉर्ड अपलोड किया गया" : "Medical record uploaded";
    case "record_downloaded": return hi ? "चिकित्सा रिकॉर्ड का निजी लिंक बनाया गया" : "Private medical record link created";
    case "record_deleted": return hi ? "चिकित्सा रिकॉर्ड हटाया गया" : "Medical record deleted";
    case "caregiver_invited": return hi ? "देखभालकर्ता को आमंत्रित किया गया" : "Caregiver invited";
    case "caregiver_joined": return hi ? "देखभालकर्ता देखभाल समूह में शामिल हुआ" : "Caregiver joined the care circle";
    case "caregiver_revoked": return hi ? "देखभालकर्ता की पहुँच रद्द की गई" : "Caregiver access revoked";
    case "emergency_contact_added": return hi ? "आपातकालीन संपर्क जोड़ा गया" : "Emergency contact added";
    case "emergency_contact_updated": return hi ? "आपातकालीन संपर्क बदला गया" : "Emergency contact updated";
    case "emergency_contact_primary_changed": return hi ? "प्राथमिक आपातकालीन संपर्क बदला गया" : "Primary emergency contact changed";
    case "emergency_contact_removed": return hi ? "आपातकालीन संपर्क हटाया गया" : "Emergency contact removed";
    case "sharing_changed": {
      const scopes: Record<string, string> = hi ? { schedule: "दवा की समय-सारणी", confirmations: "खुराक रिपोर्ट", stock: "दवा स्टॉक", appointments: "अपॉइंटमेंट", records: "चिकित्सा रिकॉर्ड" } : { schedule: "Medicine schedule", confirmations: "Dose reports", stock: "Medicine stock", appointments: "Appointments", records: "Medical records" };
      return hi ? `${scopes[event.sharing_scope] || "साझा करने की"} अनुमति ${event.allowed ? "चालू" : "बंद"} की गई` : `${scopes[event.sharing_scope] || "Sharing"} access ${event.allowed ? "enabled" : "disabled"}`;
    }
    default: return hi ? "देखभाल अपडेट दर्ज किया गया" : "Care update recorded";
  }
}

export function ActivityTimeline({ events: initialEvents, locale, canSee, ready, hasMore: initialHasMore }: { events: ActivityItem[]; locale: Locale; canSee: boolean; ready: boolean; hasMore: boolean }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [events, setEvents] = useState(initialEvents);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [messageText, setMessageText] = useState("");
  const [pending, startTransition] = useTransition();
  useEffect(() => { setEvents(initialEvents); setHasMore(initialHasMore); }, [initialEvents, initialHasMore]);
  const hi = locale === "hi";
  const filters: Array<{ id: Filter; label: string }> = [
    { id: "all", label: hi ? "सभी" : "All" }, { id: "medicines", label: hi ? "दवाएँ" : "Medicines" },
    { id: "doses", label: hi ? "खुराक" : "Doses" }, { id: "appointments", label: hi ? "अपॉइंटमेंट" : "Appointments" },
    { id: "records", label: hi ? "रिकॉर्ड" : "Records" }, { id: "sharing", label: hi ? "परिवार पहुँच" : "Family access" },
    { id: "contacts", label: hi ? "आपातकालीन संपर्क" : "Emergency contacts" },
  ];
  const visible = useMemo(() => events.filter((event) => filter === "all" || eventFilter(event.event_type) === filter), [events, filter]);
  function loadOlder() {
    const last = events.at(-1);
    if (!last || pending) return;
    setMessageText("");
    startTransition(async () => {
      const page = await loadMoreActivity({ id: last.id, created_at: last.created_at });
      if ("error" in page && page.error) { setMessageText(page.error); return; }
      setEvents((current) => [...current, ...page.events]); setHasMore(page.hasMore);
    });
  }
  return <section className="care-panel activity-timeline" id="care-activity" aria-labelledby="activity-title">
    <div className="care-section-heading"><div><h2 id="activity-title">{hi ? "देखभाल गतिविधि" : "Care activity"}</h2><p>{hi ? "दवाओं, खुराकों और साझा देखभाल के हाल के अपडेट।" : "Recent updates across medicines, doses, and shared care."}</p></div></div>
    <div className="activity-filters" role="group" aria-label={hi ? "गतिविधि फ़िल्टर" : "Activity filters"}>
      {filters.map((item) => <button type="button" key={item.id} className={filter === item.id ? "activity-filter active" : "activity-filter"} aria-pressed={filter === item.id} onClick={() => setFilter(item.id)}>{item.label}</button>)}
    </div>
    {!ready ? <p className="care-empty">{hi ? "देखभाल का इतिहास अभी उपलब्ध नहीं है। परिवार के मददगार से इसे जाँचने को कहें।" : "Care history is not available right now. Ask your family helper to check this."}</p>
      : !canSee ? <p className="care-empty">{hi ? "अभी आपकी साझा करने की अनुमति के अनुसार कोई गतिविधि उपलब्ध नहीं है।" : "No activity is available under your current sharing permissions."}</p>
      : visible.length ? <ol className="activity-list">{visible.map((event) => <li className="activity-item" key={event.id}>
        <span className={`activity-marker ${eventFilter(event.event_type)}`} aria-hidden="true" />
        <div className="activity-copy"><p>{message(event, locale)}</p><small>{event.actor}</small></div>
        <time dateTime={event.created_at}>{new Intl.DateTimeFormat(hi ? "hi-IN" : "en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(event.created_at))}</time>
      </li>)}</ol> : <p className="care-empty">{hi ? "इस फ़िल्टर में अभी कोई गतिविधि नहीं है।" : "No activity in this filter yet."}</p>}
    {ready && canSee && hasMore && <button className="text-button activity-load-more" type="button" disabled={pending} onClick={loadOlder}>{pending ? (hi ? "लोड हो रहा है…" : "Loading…") : (hi ? "पुरानी गतिविधि लोड करें" : "Load older activity")}</button>}
    {messageText && <p className="auth-error" role="alert">{tr(locale, messageText)}</p>}
    {ready && canSee && events.length > 0 && <p className="care-disclaimer">{hi ? "यह टाइमलाइन दर्ज किए गए बदलाव दिखाती है; यह दवा लिए जाने की पुष्टि नहीं करती।" : "This timeline reflects recorded updates; it cannot verify that a medicine was taken."}</p>}
  </section>;
}
