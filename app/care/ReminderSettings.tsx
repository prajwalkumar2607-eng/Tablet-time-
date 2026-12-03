"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { removePushSubscription, savePushSubscription, saveReminderPreference, saveReminderEmailPreference } from "./actions";
import type { Locale } from "@/lib/i18n";
import { tr } from "@/lib/translations";

type ReminderDose = { id: string; dueEpoch: number; profileId: string; enabled: boolean; leadMinutes: number };

export function ReminderSettings({ enabled: initialEnabled, leadMinutes: initialLead, doses, reminderStorageReady = true, pushEnabled: initialPushEnabled = false, pushSchemaReady = true, pushSenderConfigured = false, emailDoseEnabled = false, emailExpiryEnabled = false, emailAddress = "", emailSenderConfigured = false, locale = "en" }: { enabled: boolean; leadMinutes: number; doses: ReminderDose[]; reminderStorageReady?: boolean; pushEnabled?: boolean; pushSchemaReady?: boolean; pushSenderConfigured?: boolean; emailDoseEnabled?: boolean; emailExpiryEnabled?: boolean; emailAddress?: string; emailSenderConfigured?: boolean; locale?: Locale }) {
  const router=useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [leadMinutes, setLeadMinutes] = useState(initialLead);
  const [message, setMessage] = useState("");
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [pending, startTransition] = useTransition();
  const [pushEnabled, setPushEnabled] = useState(initialPushEnabled);
  const [doseEmail, setDoseEmail] = useState(emailDoseEnabled);
  const [expiryEmail, setExpiryEmail] = useState(emailExpiryEnabled);
  const say = (english: string, hindi: string) => locale === "hi" ? hindi : english;

  useEffect(() => { if ("Notification" in window) setPermission(Notification.permission); }, []);

  function decodeVapidKey(value: string) {
    const padded = value + "=".repeat((4 - value.length % 4) % 4);
    const raw = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(raw, (character) => character.charCodeAt(0));
  }

  async function enablePush() {
    setMessage("");
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) { setMessage(say("This browser does not support push notifications.", "इस ब्राउज़र में पुश सूचनाएँ उपलब्ध नहीं हैं।")); return; }
    const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!publicKey || publicKey.startsWith("replace-")) { setMessage(say("Reminders while this page is closed are not ready. Keep the care plan open, or use the phone’s Clock app.", "पेज बंद होने पर रिमाइंडर अभी उपलब्ध नहीं हैं। देखभाल योजना खुली रखें या फ़ोन की Clock ऐप इस्तेमाल करें।")); return; }
    const granted = await Notification.requestPermission(); setPermission(granted);
    if (granted !== "granted") { setMessage(say("Allow notifications in your browser to receive reminders.", "रिमाइंडर पाने के लिए ब्राउज़र में सूचनाओं की अनुमति दें।")); return; }
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      const currentSubscription = await registration.pushManager.getSubscription();
      const subscription = currentSubscription || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: decodeVapidKey(publicKey) });
      const details = subscription.toJSON();
      if (!details.endpoint) throw new Error("Browser did not return a push endpoint.");
      await savePushSubscription({ endpoint: details.endpoint, keys: details.keys });
      setPushEnabled(true); setMessage(say("Device reminders are enabled. They can arrive while the browser is closed.", "डिवाइस रिमाइंडर चालू हैं। ब्राउज़र बंद होने पर भी आ सकते हैं।"));
    } catch { setMessage(say("Could not turn on reminders. Check browser notification permission, or ask your family helper for help.", "रिमाइंडर चालू नहीं हो सके। ब्राउज़र सूचना अनुमति जाँचें या परिवार के मददगार से मदद लें।")); }
  }

  async function disablePush() {
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      let keepDeviceSubscription = false;
      if (subscription) { const result = await removePushSubscription(subscription.endpoint); keepDeviceSubscription = result.keepDeviceSubscription; }
      if (subscription && !keepDeviceSubscription) await subscription.unsubscribe();
      setPushEnabled(false); setMessage(say("Device reminders are off for this browser.", "इस ब्राउज़र के लिए डिवाइस रिमाइंडर बंद हैं।"));
    } catch { setMessage(say("Could not turn off device reminders. Try again from this browser.", "डिवाइस रिमाइंडर बंद नहीं हो सके। इस ब्राउज़र से फिर प्रयास करें।")); }
  }

  async function setPreference(nextEnabled: boolean) {
    setMessage("");
    if (nextEnabled) {
      if (!("Notification" in window)) { setMessage(say("This browser does not support desktop notifications.", "इस ब्राउज़र में डेस्कटॉप सूचनाएँ उपलब्ध नहीं हैं।")); return; }
      const permission = await Notification.requestPermission();
      setPermission(permission);
      if (permission !== "granted") { setMessage(say("Allow notifications in your browser to receive reminders.", "रिमाइंडर पाने के लिए ब्राउज़र में सूचनाओं की अनुमति दें।")); return; }
    }
    const form = new FormData();
    form.set("enabled", String(nextEnabled));
    form.set("leadMinutes", String(leadMinutes));
    startTransition(async () => {
      try {
        const saved = await saveReminderPreference(form);
        setEnabled(saved.enabled);
        setLeadMinutes(saved.leadMinutes);
        setMessage(saved.enabled ? say("Browser reminders are on for this account.", "इस खाते के लिए ब्राउज़र रिमाइंडर चालू हैं।") : say("Browser reminders are off.", "ब्राउज़र रिमाइंडर बंद हैं।"));
        router.refresh();
      } catch { setMessage(say("We could not save reminder settings. Ask your family helper to check the connection and try again.", "रिमाइंडर सेटिंग सहेजी नहीं जा सकीं। परिवार के मददगार से कनेक्शन जाँचकर फिर कोशिश करने को कहें।")); }
    });
  }

  function saveLeadTime() {
    const form = new FormData(); form.set("enabled", String(enabled)); form.set("leadMinutes", String(leadMinutes));
    startTransition(async () => {
      try { const saved = await saveReminderPreference(form); setEnabled(saved.enabled); setLeadMinutes(saved.leadMinutes); setMessage(say("Reminder timing saved.", "रिमाइंडर का समय सहेजा गया।")); router.refresh(); }
      catch { setMessage(say("We could not save reminder settings. Ask your family helper to check the connection and try again.", "रिमाइंडर सेटिंग सहेजी नहीं जा सकीं। परिवार के मददगार से कनेक्शन जाँचकर फिर कोशिश करने को कहें।")); }
    });
  }

  function saveEmailSettings() {
    const form = new FormData(); form.set("doseEmails", String(doseEmail)); form.set("expiryEmails", String(expiryEmail));
    startTransition(async () => {
      try { await saveReminderEmailPreference(form); setMessage(say("Email reminder choices saved.", "ईमेल रिमाइंडर विकल्प सहेजे गए।")); router.refresh(); }
      catch { setMessage(say("We could not save email reminders. Check the connection and try again.", "ईमेल रिमाइंडर सहेजे नहीं जा सके। कनेक्शन जाँचकर फिर कोशिश करें।")); }
    });
  }

  useEffect(() => {
    if (!doses.some((dose) => dose.enabled) || !("Notification" in window) || Notification.permission !== "granted") return;
    const check = () => {
      const now = Date.now();
      const dueNow: ReminderDose[] = [];
      for (const dose of doses) {
        const due = dose.dueEpoch * 1000;
        const key = `tablet-time-reminder:${dose.profileId}:${dose.id}`;
        try {
          if (localStorage.getItem(key)) continue;
          const snoozedUntil = Number(localStorage.getItem(`${key}:snoozed-until`));
          const hasSnooze = Number.isFinite(snoozedUntil) && snoozedUntil > 0;
          const notifyAt = hasSnooze ? snoozedUntil : due - dose.leadMinutes * 60_000;
          const expiresAt = hasSnooze ? snoozedUntil + 10 * 60_000 : due + 10 * 60_000;
          if (dose.enabled && now >= notifyAt && now <= expiresAt) dueNow.push(dose);
        } catch { /* Storage may be disabled; the page can still show the dose schedule. */ }
      }
      if (!dueNow.length) return;
      try {
        const notification = new Notification("Tablet Time reminder", {
          body: locale === "hi"
            ? "दवा की याद दिलाने का समय है। व्यक्ति चुनने के लिए Tablet Time खोलें।"
            : "A medicine reminder is due. Open Tablet Time and choose a person.",
          tag: "tablet-time-family-dose-reminder",
        });
        notification.onclick = () => {
          window.focus();
          window.location.assign("/account?reminder=1");
          notification.close();
        };
        for (const dose of dueNow) {
          const key = `tablet-time-reminder:${dose.profileId}:${dose.id}`;
          localStorage.setItem(key, "sent");
          localStorage.removeItem(`${key}:snoozed-until`);
        }
      } catch { /* Keep the schedule usable if the browser blocks a notification. */ }
    };
    check();
    const timer = window.setInterval(check, 20_000);
    return () => window.clearInterval(timer);
  }, [doses, locale]);

  return <section className="care-panel reminder-panel" aria-labelledby="reminder-title">
    <div className="care-section-heading"><div><h2 id="reminder-title">{tr(locale, "Medication reminders")}</h2><p>{locale === "hi" ? "आज की अपुष्ट खुराकों के लिए ब्राउज़र सूचना।" : "Browser notifications for today’s unconfirmed doses."}</p></div></div>
    {!reminderStorageReady && <p className="auth-error" role="status">{locale === "hi" ? "रिमाइंडर सेटिंग अभी उपलब्ध नहीं हैं। समय-सारणी प्रिंट करें या परिवार के मददगार से फ़ोन की Clock ऐप में अलार्म लगाने को कहें।" : "Reminder settings are not available right now. Print the schedule or ask your family helper to set alarms in the phone’s Clock app."}</p>}
    <div className="reminder-controls"><label className="auth-field"><span>{tr(locale, "Remind me")}</span><select disabled={!reminderStorageReady || pending} value={leadMinutes} onChange={(event) => setLeadMinutes(Number(event.target.value))}><option value={0}>{tr(locale, "At dose time")}</option>{[5,10,15,30].map((minutes) => <option key={minutes} value={minutes}>{minutes} {tr(locale, "minutes before")}</option>)}</select></label><button className="action-button" type="button" disabled={!reminderStorageReady || pending} onClick={() => enabled && permission === "granted" ? saveLeadTime() : setPreference(true)}>{pending ? (locale === "hi" ? "सहेज रहे हैं…" : "Saving…") : enabled && permission === "granted" ? tr(locale, "Save timing") : tr(locale, "Enable browser notifications")}</button>{enabled && <button className="text-button" type="button" disabled={!reminderStorageReady || pending} onClick={() => setPreference(false)}>{tr(locale, "Turn off")}</button>}</div>
    <div className="reminder-controls">{pushEnabled || (pushSenderConfigured && pushSchemaReady) ? <button className="action-button" type="button" onClick={() => pushEnabled ? void disablePush() : void enablePush()}>{pushEnabled ? tr(locale, "Turn off device reminders") : tr(locale, "Enable reminders when closed")}</button> : <button className="action-button" type="button" disabled aria-describedby="push-status">{tr(locale, "Closed-browser reminders unavailable")}</button>}</div>
    <div className="reminder-email-settings">
      <h3>{say("Email reminders", "ईमेल रिमाइंडर")}</h3>
      <p>{emailAddress ? `${say("Send to", "इस पते पर भेजें")}: ${emailAddress}` : say("Use the email address on this signed-in account.", "इस खाते में दिए ईमेल पते का उपयोग होगा।")}</p>
      <label><input type="checkbox" checked={doseEmail} onChange={event=>setDoseEmail(event.target.checked)}/> {say("Email me when a dose is due", "खुराक के समय ईमेल भेजें")}</label>
      <label><input type="checkbox" checked={expiryEmail} onChange={event=>setExpiryEmail(event.target.checked)}/> {say("Email me before a medicine pack expires", "दवा के पैक की समाप्ति से पहले ईमेल भेजें")}</label>
      <button className="text-button" type="button" disabled={!reminderStorageReady || pending} onClick={saveEmailSettings}>{say("Save email choices", "ईमेल विकल्प सहेजें")}</button>
      {!emailSenderConfigured && <p className="care-disclaimer">{say("Email delivery is not configured yet. These choices stay off until the service is connected.", "ईमेल सेवा अभी जुड़ी नहीं है। सेवा जुड़ने तक ये विकल्प बंद रहेंगे।")}</p>}
    </div>
    {!pushEnabled && <p className="care-disclaimer" id="push-status">{!pushSchemaReady || !pushSenderConfigured ? tr(locale, "Browser reminders work only while this care plan is open. Closed-browser reminders are unavailable right now.") : (locale === "hi" ? "पेज बंद होने पर रिमाइंडर तैयार हैं, लेकिन इस डिवाइस पर चालू नहीं हैं।" : "Reminders while the page is closed are ready, but not turned on for this device.")}</p>}
    {!pushEnabled && (!pushSenderConfigured || !pushSchemaReady) && <p className="care-disclaimer">{locale === "hi" ? "बैकअप के लिए ऊपर दी गई समय-सारणी प्रिंट करें या फ़ोन की Clock ऐप में अलार्म लगाएँ। फ़ोन अलार्म Tablet Time में रिपोर्ट दर्ज नहीं करता।" : "For a backup, print the schedule above or set alarms in the phone’s Clock app. Phone alarms do not record reports in Tablet Time."}</p>}
    {message && <p className="care-success" role="status">{message}</p>}
    <p className="care-disclaimer">{locale === "hi" ? "याद दिलाने वाली सूचना केवल ऐप खोलती है। उसे बंद करना, स्नूज़ करना या खोलना दवा लेने की रिपोर्ट दर्ज नहीं करता। दवा लेने के बाद सही व्यक्ति की प्रोफ़ाइल खोलें और “मैंने यह दवा ले ली” चुनें।" : "A reminder only opens the app. Dismissing, snoozing, or opening it never records a dose as taken. After the medicine is taken, open the correct person’s profile and choose “I took this medicine.”"}</p>
    <p className="care-disclaimer">{locale === "hi" ? "सूचनाएँ देर से आ सकती हैं या न पहुँचें। आपात स्थिति या निरंतर निगरानी के लिए इन पर निर्भर न रहें। लॉक स्क्रीन पर सूचना सामान्य रखी जाती है।" : "Notifications may be delayed or unavailable. Do not rely on them for emergencies or continuous monitoring. Lock-screen notification text is kept generic."}</p>
  </section>;
}
