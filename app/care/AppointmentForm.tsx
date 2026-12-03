"use client";

import { useActionState, useState } from "react";
import { addAppointment, updateAppointmentStatus, type CareActionState } from "./actions";
import { getLanguageOption, type Locale } from "@/lib/locales";
import { tr, trError } from "@/lib/translations";

type Appointment = { id: string; title: string; provider_name: string; location: string; notes: string; appointment_date: string; appointment_time: string; status: string };
type Medicine = { name: string; prescribed_dose: string; instructions: string; schedule_label: string };

function familiarTime(value: string, locale: Locale) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.slice(0, 5));
  if (!match) return value;
  const hour24 = Number(match[1]); const minute = Number(match[2]); const hour = hour24 % 12 || 12;
  if (locale === "hi") return `${hour24 === 0 || hour24 >= 21 ? "रात" : hour24 < 12 ? "सुबह" : hour24 < 17 ? "दोपहर" : "शाम"} ${hour}${minute ? `:${String(minute).padStart(2, "0")}` : ""} बजे`;
  return new Date(`1970-01-01T${value.slice(0, 5)}:00Z`).toLocaleTimeString(getLanguageOption(locale).tag, { hour: "numeric", ...(minute ? { minute: "2-digit" as const } : {}), timeZone: "UTC" });
}

export function AppointmentForm({ appointments, medicines = [], patientName, canManage, canSee, localDate, patientTimeZone, locale = "en" }: { appointments: Appointment[]; medicines?: Medicine[]; patientName: string; canManage: boolean; canSee: boolean; localDate: string; patientTimeZone: string; locale?: Locale }) {
  const [state, formAction, pending] = useActionState<CareActionState, FormData>(addAppointment, null);
  const [speechMessage, setSpeechMessage] = useState("");
  function readAppointment(appointment: Appointment) {
    if (!("speechSynthesis" in window)) { setSpeechMessage(locale === "hi" ? "इस ब्राउज़र में अपॉइंटमेंट सुनना उपलब्ध नहीं है।" : "Read aloud is not supported in this browser."); return; }
    window.speechSynthesis.cancel();
    const date = new Date(`${appointment.appointment_date}T12:00:00Z`).toLocaleDateString(getLanguageOption(locale).tag, { dateStyle: "full", timeZone: "UTC" });
    const spokenTime = familiarTime(appointment.appointment_time, locale);
    const text = locale === "hi" ? `अपॉइंटमेंट। ${appointment.title}। तारीख ${date}। समय ${spokenTime}। मरीज़ का समय क्षेत्र ${patientTimeZone}। ${appointment.provider_name ? `चिकित्सक ${appointment.provider_name}।` : ""} ${appointment.location ? `जगह ${appointment.location}।` : ""} ${appointment.notes ? `नोट्स ${appointment.notes}।` : ""}` : `Appointment. ${appointment.title}. ${date}, ${spokenTime}, patient time zone ${patientTimeZone}. ${appointment.provider_name ? `Clinician: ${appointment.provider_name}.` : ""} ${appointment.location ? `Location: ${appointment.location}.` : ""} ${appointment.notes ? `Notes: ${appointment.notes}.` : ""}`;
    const utterance = new SpeechSynthesisUtterance(text); utterance.lang = locale === "hi" ? getLanguageOption(locale).tag : "en-IN";
    utterance.onend = () => setSpeechMessage(""); window.speechSynthesis.speak(utterance);
    setSpeechMessage(locale === "hi" ? "अपॉइंटमेंट पढ़ा जा रहा है।" : "Reading appointment details aloud.");
  }
  function printVisitSheet(id: string) {
    const sheet = document.getElementById(`visit-sheet-${id}`);
    if (!sheet) return;
    sheet.classList.add("is-printing"); document.body.classList.add("print-visit-sheet");
    const finish = () => { sheet.classList.remove("is-printing"); document.body.classList.remove("print-visit-sheet"); window.removeEventListener("afterprint", finish); };
    window.addEventListener("afterprint", finish, { once: true }); window.print();
  }
  return <section className="care-panel" aria-labelledby="appointments-title">
    <div className="care-section-heading"><div><h2 id="appointments-title">{tr(locale, "Appointments")}</h2><p>{locale === "hi" ? `सभी समय मरीज़ के समय क्षेत्र ${patientTimeZone} में हैं।` : `All times are shown in the patient’s time zone: ${patientTimeZone}.`}</p></div></div>
    {!canSee ? <div className="care-empty"><strong>{locale === "hi" ? "अपॉइंटमेंट साझा नहीं किए गए हैं" : "Appointments are not shared"}</strong><p>{locale === "hi" ? "मरीज़ परिवार पहुँच सेटिंग में अपॉइंटमेंट साझा कर सकते हैं।" : "The patient can enable appointment sharing in family access."}</p></div> : appointments.length ? <div className="care-medicine-list">{appointments.map((appointment) => <article className="care-medicine-card appointment-card" key={appointment.id}>
      <div><h3>{appointment.title}</h3><p>{new Date(`${appointment.appointment_date}T12:00:00Z`).toLocaleDateString(getLanguageOption(locale).tag, { dateStyle: "full", timeZone: "UTC" })} · {familiarTime(appointment.appointment_time, locale)} · {patientTimeZone}</p>{appointment.provider_name && <p>{appointment.provider_name}</p>}{appointment.location && <p>{appointment.location}</p>}{appointment.notes && <p>{appointment.notes}</p>}</div>
      <div className="appointment-status"><span className={`dose-status ${appointment.status}`}>{locale === "hi" ? (appointment.status === "scheduled" ? "निर्धारित" : appointment.status === "completed" ? "पूरा हुआ" : "रद्द") : appointment.status}</span><button className="text-button" type="button" onClick={() => readAppointment(appointment)}>{locale === "hi" ? "अपॉइंटमेंट सुनें" : "Hear appointment"}</button><button className="text-button" type="button" onClick={() => printVisitSheet(appointment.id)}>{locale === "hi" ? "विज़िट शीट प्रिंट करें" : "Print visit sheet"}</button>{canManage && appointment.status === "scheduled" && <form action={updateAppointmentStatus}><input type="hidden" name="appointmentId" value={appointment.id}/><button className="text-button" name="status" value="completed">{locale === "hi" ? "पूरा चिह्नित करें" : "Mark completed"}</button><button className="text-button" name="status" value="cancelled">{tr(locale, "Cancel")}</button></form>}</div>
      <article className="visit-print-sheet" id={`visit-sheet-${appointment.id}`} aria-hidden="true"><p className="eyebrow">{locale === "hi" ? "विज़िट शीट" : "VISIT SHEET"}</p><h1>{appointment.title}</h1><p><strong>{locale === "hi" ? "मरीज़" : "Patient"}:</strong> {patientName}</p><p>{new Date(`${appointment.appointment_date}T12:00:00Z`).toLocaleDateString(locale === "hi" ? "hi-IN" : "en", { dateStyle: "full", timeZone: "UTC" })} · {appointment.appointment_time.slice(0,5)} · {patientTimeZone}</p>{appointment.provider_name&&<p>{locale === "hi" ? "चिकित्सक" : "Clinician"}: {appointment.provider_name}</p>}{appointment.location&&<p>{locale === "hi" ? "जगह" : "Location"}: {appointment.location}</p>}{appointment.notes&&<p>{locale === "hi" ? "नोट्स" : "Notes"}: {appointment.notes}</p>}<h2>{locale === "hi" ? "दवाएँ" : "Medicines"}</h2>{medicines.length ? <ul>{medicines.map((medicine,index)=><li key={`${medicine.name}-${index}`}><strong>{medicine.name}</strong> · {medicine.prescribed_dose}{medicine.schedule_label?` · ${medicine.schedule_label}`:""}{medicine.instructions?` · ${medicine.instructions}`:""}</li>)}</ul> : <p>{locale === "hi" ? "कोई दवा सूचीबद्ध नहीं है।" : "No medicines are listed."}</p>}<h2>{locale === "hi" ? "डॉक्टर से पूछने के सवाल" : "Questions for the clinician"}</h2><p>1. ________________________________________________</p><p>2. ________________________________________________</p><p>3. ________________________________________________</p><p className="visit-private-note">{locale === "hi" ? "इस प्रिंटआउट में निजी स्वास्थ्य जानकारी है। इसे सुरक्षित रखें।" : "This printout contains private health information. Keep it somewhere safe."}</p></article>
    </article>)}</div> : <div className="care-empty"><strong>{locale === "hi" ? "अभी कोई अपॉइंटमेंट नहीं है" : "No appointments yet"}</strong><p>{locale === "hi" ? "अगली मुलाक़ात की जानकारी यहाँ जोड़ें।" : "Add the next visit details when you have them."}</p></div>}
    {speechMessage && <p className="care-disclaimer" role="status">{speechMessage}</p>}
    {canManage && <form className="care-form appointment-form" action={formAction}>
      <h3>{locale === "hi" ? "अपॉइंटमेंट जोड़ें" : "Add an appointment"}</h3>
      <label className="auth-field"><span>{locale === "hi" ? "अपॉइंटमेंट या विज़िट का प्रकार" : "Appointment or visit type"}</span><input name="title" required maxLength={120} placeholder={locale === "hi" ? "जैसे: कार्डियोलॉजी फॉलो-अप" : "e.g. Cardiology follow-up"}/></label>
      <p className="care-disclaimer">{locale === "hi" ? `यह समय मरीज़ के समय क्षेत्र ${patientTimeZone} में सहेजा जाएगा। यात्रा के दौरान इसे जाँचें।` : `This time will be saved in the patient’s time zone (${patientTimeZone}). Check it when traveling.`}</p>
      <div className="care-form-grid"><label className="auth-field"><span>{locale === "hi" ? "तारीख" : "Date"}</span><input name="date" type="date" required min={localDate}/></label><label className="auth-field"><span>{locale === "hi" ? `समय (${patientTimeZone})` : `Time (${patientTimeZone})`}</span><input name="time" type="time" required/></label><label className="auth-field"><span>{locale === "hi" ? "चिकित्सक (वैकल्पिक)" : "Clinician (optional)"}</span><input name="provider" maxLength={120}/></label><label className="auth-field"><span>{locale === "hi" ? "स्थान (वैकल्पिक)" : "Location (optional)"}</span><input name="location" maxLength={180}/></label></div>
      <label className="auth-field"><span>{locale === "hi" ? "नोट्स (वैकल्पिक)" : "Notes (optional)"}</span><textarea name="notes" maxLength={600} placeholder={locale === "hi" ? "सवालों या दस्तावेज़ों की सूची लाएँ" : "Bring a list of questions or documents"}/></label>
      {state?.error && <p className="auth-error" role="alert">{trError(locale, state.error)}</p>}{state?.success && <p className="care-success" role="status">{tr(locale, state.success)}</p>}
      <button className="auth-button" disabled={pending}>{pending ? (locale === "hi" ? "सहेज रहे हैं…" : "Saving…") : (locale === "hi" ? "अपॉइंटमेंट सहेजें" : "Save appointment")}</button>
    </form>}
  </section>;
}
