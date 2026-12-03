"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { addMedicine, reportDose, correctDoseReport, updateMedicine, adjustMedicineStock, discontinueMedicine, type CareActionState } from "./actions";
import { tr, trError } from "@/lib/translations";
import { getLanguageOption, type Locale } from "@/lib/locales";

export function MedicineForm({ localDate, locale = "en" }: { localDate: string; locale?: Locale }) {
  const [state, formAction, pending] = useActionState<CareActionState, FormData>(addMedicine, null);
  return <form className="care-form" action={formAction}>
    <div className="care-form-heading"><h2>{tr(locale, "Add a medicine")}</h2><p>{locale === "hi" ? "डॉक्टर द्वारा बताए गए खुराक और निर्देश दर्ज करें।" : "Use the dose and instructions supplied by the prescriber."}</p></div>
    <div className="care-form-grid">
      <label className="auth-field"><span>{tr(locale, "Medicine name")}</span><input name="name" required maxLength={100} placeholder="e.g. Vitamin D3" /></label>
      <label className="auth-field"><span>{tr(locale, "Prescribed dose")}</span><input name="dose" required maxLength={80} placeholder="e.g. 1 capsule" /></label>
      <label className="auth-field"><span>{tr(locale, "Schedule times")}</span><input name="times" required placeholder="08:00, 20:00" aria-describedby="care-times-help" /><small id="care-times-help">{locale === "hi" ? "रोज़ के निश्चित समय; अधिकतम 8 समय अल्पविराम से अलग करें। वैकल्पिक दिनों या ज़रूरत पड़ने पर ली जाने वाली दवा के लिए इस समय-सारणी का उपयोग न करें।" : "Fixed daily times only; separate up to 8 times with commas. This does not support alternate-day or as-needed schedules."}</small></label>
      <label className="auth-field"><span>{tr(locale, "Stock quantity")}</span><input name="stock" type="number" min="0" max="99999" step="0.001" required defaultValue="30" /></label>
      <label className="auth-field"><span>{locale === "hi" ? "दवा के पैक की समाप्ति तारीख" : "Medicine pack expiry date"} <small>{locale === "hi" ? "वैकल्पिक" : "optional"}</small></span><input name="expiryDate" type="date" /><small>{locale === "hi" ? "डिब्बे पर लिखी तारीख देखें। इलाज की अंतिम तारीख अलग है।" : "Copy the date from the package. This differs from the treatment end date."}</small></label>
      <label className="auth-field"><span>{tr(locale, "Start date")}</span><input name="startDate" type="date" required defaultValue={localDate} /></label>
      <label className="auth-field"><span>{tr(locale, "End date")} <small>{locale === "hi" ? "वैकल्पिक" : "optional"}</small></span><input name="endDate" type="date" /></label>
      <label className="auth-field"><span>{locale === "hi" ? "स्टॉक इकाई" : "Stock unit"}</span><select name="stockUnit" defaultValue="units"><option value="units">{locale === "hi" ? "टैबलेट / कैप्सूल / अन्य इकाइयाँ" : "Tablets, capsules, or other units"}</option><option value="mL">mL</option><option value="drops">{locale === "hi" ? "बूँदें" : "Drops"}</option></select></label>
      <label className="auth-field"><span>{tr(locale, "Refill threshold")}</span><input name="threshold" type="number" min="0" max="99999" step="0.001" required defaultValue="7" /></label>
      <label className="auth-field"><span>{locale === "hi" ? "प्रति खुराक स्टॉक इकाइयाँ" : "Stock units per dose"}</span><input name="unitsPerDose" type="number" min="0.001" max="999" step="0.001" required defaultValue="1" /></label>
    </div>
    <label className="auth-field"><span>{tr(locale, "Prescribed instructions")} <small>{locale === "hi" ? "वैकल्पिक" : "optional"}</small></span><textarea name="instructions" maxLength={300} rows={2} placeholder={locale === "hi" ? "डॉक्टर द्वारा दिए गए निर्देश ज्यों के त्यों लिखें" : "Enter instructions exactly as provided by the prescriber"} /></label>
    {state?.error && <p className="auth-error" role="alert">{trError(locale,state.error)}</p>}
    {state?.success && <p className="care-success" role="status">{tr(locale,state.success)}</p>}
    <button className="auth-button" type="submit" disabled={pending}>{pending ? (locale === "hi" ? "सहेज रहे हैं…" : "Saving…") : tr(locale, "Save medicine")}</button>
    <p className="care-disclaimer">{locale === "hi" ? "Tablet Time आपके दर्ज किए गए विवरण सहेजता है। यह दवा की खुराक की सलाह या बदलाव नहीं करता। केवल डॉक्टर के निर्देशों से मेल खाने वाली रोज़ की निश्चित समय-सारणी दर्ज करें।" : "Tablet Time records the details you enter. It does not recommend or change medicine doses. Use only a fixed daily schedule that matches the prescriber’s instructions."}</p>
  </form>;
}

export function PrintTodaySchedule({ locale = "en" }: { locale?: Locale }) {
  const hi = locale === "hi";
  return <button type="button" className="text-button print-schedule-button" onClick={() => window.print()}>
    {hi ? "आज की समय-सारणी प्रिंट करें" : "Print today’s schedule"}
  </button>;
}

export function HearTextButton({ text, locale = "en" }: { text: string; locale?: Locale }) {
  const [message, setMessage] = useState("");
  const [reading, setReading] = useState(false);
  function read() {
    if (reading && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      setReading(false);
      setMessage(locale === "hi" ? "पढ़ना रोक दिया गया।" : "Reading stopped.");
      return;
    }
    if (!("speechSynthesis" in window)) {
      setMessage(locale === "hi" ? "इस फ़ोन पर पढ़कर सुनाना उपलब्ध नहीं है। यही जानकारी ऊपर लिखी है।" : "Read aloud is not available on this device. The same information is written above.");
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale === "hi" ? getLanguageOption(locale).tag : "en-IN";
    utterance.onend = () => { setReading(false); setMessage(""); };
    utterance.onerror = () => { setReading(false); setMessage(locale === "hi" ? "आवाज़ उपलब्ध नहीं है। यही जानकारी ऊपर लिखी है।" : "Read aloud is unavailable. The same information is written above."); };
    window.speechSynthesis.speak(utterance);
    setReading(true);
    setMessage(locale === "hi" ? "सुनाया जा रहा है।" : "Reading aloud.");
  }
  return <span className="hear-text-control"><button className="text-button" type="button" onClick={read}>{reading ? (locale === "hi" ? "पढ़ना रोकें" : "Stop reading") : (locale === "hi" ? "यह सुनें" : "Hear this")}</button>{message && <small className="hear-text-status" role="status">{message}</small>}</span>;
}

export function SnoozeDoseReminder({ profileId, doseEventId, locale = "en" }: { profileId: string; doseEventId: string; locale?: Locale }) {
  const [message, setMessage] = useState("");
  const [remindAt, setRemindAt] = useState<number | null>(null);
  const prefix = `tablet-time-reminder:${profileId}:${doseEventId}`;
  useEffect(() => {
    try {
      const saved = Number(localStorage.getItem(`${prefix}:snoozed-until`));
      if (Number.isFinite(saved) && saved > 0) setRemindAt(saved);
    } catch { /* The in-page reminder can still be set during this visit. */ }
  }, [prefix]);
  useEffect(() => {
    if (remindAt === null) return;
    const check = () => {
      if (Date.now() < remindAt) return;
      setMessage(locale === "hi" ? "याद दिलाना: इस खुराक की रिपोर्ट अभी पुष्टि नहीं हुई है। दवा लेने के बाद सही विकल्प चुनें।" : "Reminder: this dose is still unconfirmed. Choose the correct report after checking what happened.");
      setRemindAt(null);
      try { localStorage.removeItem(`${prefix}:snoozed-until`); } catch { /* The visible reminder is already shown. */ }
    };
    check();
    const timer = window.setInterval(check, 5_000);
    return () => window.clearInterval(timer);
  }, [remindAt, prefix, locale]);
  function snooze() {
    try {
      localStorage.removeItem(prefix);
      const time = Date.now() + 10 * 60_000;
      localStorage.setItem(`${prefix}:snoozed-until`, String(time));
      setRemindAt(time);
      setMessage(locale === "hi" ? "दवा की रिपोर्ट अभी पुष्टि नहीं हुई है। यह पेज खुला रहने पर 10 मिनट बाद स्क्रीन पर फिर याद दिलाएँगे।" : "This dose stays unconfirmed. We’ll remind you on this screen in 10 minutes if this care page stays open.");
    } catch {
      setMessage(locale === "hi" ? "रिमाइंडर सहेजा नहीं जा सका। दवा लेने के बाद ही रिपोर्ट दर्ज करें।" : "The reminder could not be saved. Record the dose only after the medicine is taken.");
    }
  }
  return <div className="dose-snooze"><button className="text-button" type="button" onClick={snooze}>{locale === "hi" ? "10 मिनट बाद याद दिलाएँ" : "Remind me in 10 minutes"}</button>{message && <p className="care-disclaimer" role="status">{message}</p>}</div>;
}

export type EditableMedicine = { id:string; name:string; prescribed_dose:string; instructions:string; schedule_label:string; stock_quantity:number; refill_threshold:number; units_per_dose:number; stock_unit:string; start_date:string; end_date:string };

export function MedicineManager({ medicine, locale = "en" }: { medicine:EditableMedicine; locale?:Locale }) {
  const [editState, editAction, editing] = useActionState<CareActionState, FormData>(updateMedicine, null);
  const [stockState, stockAction, adjusting] = useActionState<CareActionState, FormData>(adjustMedicineStock, null);
  const hi = locale === "hi";
  return <details className="medicine-manager"><summary>{hi ? "दवा का विवरण बदलें या स्टॉक भरें" : "Edit details or update stock"}</summary>
    <form className="care-form" action={editAction}>
      <input type="hidden" name="medicineId" value={medicine.id}/>
      <div className="care-form-grid">
        <label className="auth-field"><span>{tr(locale,"Medicine name")}</span><input name="name" required maxLength={100} defaultValue={medicine.name}/></label>
        <label className="auth-field"><span>{tr(locale,"Prescribed dose")}</span><input name="dose" required maxLength={80} defaultValue={medicine.prescribed_dose}/></label>
        <label className="auth-field"><span>{tr(locale,"Schedule times")}</span><input name="times" required defaultValue={medicine.schedule_label}/></label>
        <label className="auth-field"><span>{tr(locale,"Start date")}</span><input name="startDate" type="date" required defaultValue={medicine.start_date}/></label>
        <label className="auth-field"><span>{tr(locale,"End date")}</span><input name="endDate" type="date" defaultValue={medicine.end_date}/></label>
        <label className="auth-field"><span>{hi ? "स्टॉक इकाई" : "Stock unit"}</span><select name="stockUnit" defaultValue={medicine.stock_unit}><option value="units">{hi ? "टैबलेट / कैप्सूल / अन्य इकाइयाँ" : "Tablets, capsules, or other units"}</option><option value="mL">mL</option><option value="drops">{hi ? "बूँदें" : "Drops"}</option></select></label>
        <label className="auth-field"><span>{tr(locale,"Refill threshold")}</span><input name="threshold" type="number" min="0" max="99999" step="0.001" defaultValue={medicine.refill_threshold}/></label>
        <label className="auth-field"><span>{hi ? "स्टॉक की एक खुराक में इकाइयाँ" : "Stock units per dose"}</span><input name="unitsPerDose" type="number" min="0.001" max="999" step="0.001" defaultValue={medicine.units_per_dose}/></label>
      </div>
      <label className="auth-field"><span>{tr(locale,"Prescribed instructions")}</span><textarea name="instructions" maxLength={300} rows={2} defaultValue={medicine.instructions}/></label>
      {editState?.error&&<p className="auth-error" role="alert">{trError(locale,editState.error)}</p>}{editState?.success&&<p className="care-success" role="status">{tr(locale,editState.success)}</p>}
      <button className="action-button" disabled={editing}>{editing?(hi?"सहेज रहे हैं…":"Saving…"):(hi?"दवा विवरण सहेजें":"Save medicine details")}</button>
    </form>
    <form className="care-form stock-adjust-form" action={stockAction}>
      <input type="hidden" name="medicineId" value={medicine.id}/>
      <p>{hi?`मौजूदा स्टॉक: ${medicine.stock_quantity} ${medicine.stock_unit}`:`Current stock: ${medicine.stock_quantity} ${medicine.stock_unit}`}</p>
      <div className="care-form-grid"><label className="auth-field"><span>{hi?`जोड़ने या घटाने की मात्रा (${medicine.stock_unit})`:`Amount to add or remove (${medicine.stock_unit})`}</span><input name="delta" type="number" step="0.001" min="-99999" max="99999" required placeholder={hi?"जैसे 30 जोड़ने के लिए 30":"For example, 30 to add"}/></label><label className="auth-field"><span>{hi?"पैक की समाप्ति तारीख (वैकल्पिक)":"Pack expiry date (optional)"}</span><input name="expiryDate" type="date"/><small>{hi?"नई पैक मात्रा जोड़ते समय डिब्बे पर लिखी तारीख दर्ज करें।":"When adding a new pack, enter the date printed on its package."}</small></label><label className="auth-field"><span>{hi?"कारण":"Reason"}</span><input name="reason" maxLength={160} defaultValue={hi?"दवा फिर से भरी":"Medicine refill"}/></label></div>
      {stockState?.error&&<p className="auth-error" role="alert">{trError(locale,stockState.error)}</p>}{stockState?.success&&<p className="care-success" role="status">{tr(locale,stockState.success)}</p>}
      <button className="text-button" disabled={adjusting}>{adjusting?(hi?"सहेज रहे हैं…":"Saving…"):(hi?"स्टॉक बदलें":"Record stock change")}</button>
    </form>
    <form action={discontinueMedicine} onSubmit={(event)=>{if(!window.confirm(hi?"इस दवा को सक्रिय सूची से हटाएँ? पुरानी रिपोर्ट इतिहास में रहेंगी।":"Discontinue this medicine? Past reports will remain in history.")) event.preventDefault();}}>
      <input type="hidden" name="medicineId" value={medicine.id}/><button className="text-button record-delete" type="submit">{hi?"दवा बंद करें":"Discontinue medicine"}</button>
    </form>
  </details>;
}

export function DoseReportForm({ doseEventId, status, patientName, reporterLabel, canCorrect = false, accountReporter = false, locale = "en" }: { doseEventId: string; status: string; patientName: string; reporterLabel?: string; canCorrect?: boolean; accountReporter?: boolean; locale?: Locale }) {
  const [state, formAction, pending] = useActionState<CareActionState, FormData>(reportDose, null);
  const [correctionState, correctionAction, correcting] = useActionState<CareActionState, FormData>(correctDoseReport, null);
  const [choice, setChoice] = useState<"reported_taken" | "reported_not_taken" | null>(null);
  const [correctionOpen, setCorrectionOpen] = useState(false);
  const [correctionChoice, setCorrectionChoice] = useState<"reported_taken" | "reported_not_taken">(status === "reported_taken" ? "reported_not_taken" : "reported_taken");
  const [transcript, setTranscript] = useState("");
  const [voiceMessage, setVoiceMessage] = useState("");
  const [reporter, setReporter] = useState<"patient" | "helper" | null>(null);
  const [helperName, setHelperName] = useState("");
  const [listening, setListening] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  type Recognition = { lang: string; interimResults: boolean; continuous: boolean; onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; start: () => void; stop: () => void };
  const recognitionRef = useRef<Recognition | null>(null);
  const tx = (value: string) => tr(locale, value);
  if (status !== "pending") return <div className="dose-action-wrap">
    <div className="dose-reported"><strong>{tr(locale, status === "reported_taken" ? "Reported taken" : "Reported not taken")}</strong><span>{reporterLabel ? `${tx("Entered by")} ${reporterLabel}` : tx("Reporter not recorded")}</span></div>
    {canCorrect && <>
      <button className="text-button" type="button" onClick={() => setCorrectionOpen((open) => !open)} aria-expanded={correctionOpen}>{tx(correctionOpen ? "Cancel correction" : "Correct this report")}</button>
      {correctionOpen && <form className="dose-actions" action={correctionAction}>
        <input type="hidden" name="doseEventId" value={doseEventId}/>
        <fieldset className="reporter-choice"><legend>{tx("Choose the correct report")}</legend>
          <label><input type="radio" name="status" value="reported_taken" checked={correctionChoice === "reported_taken"} onChange={() => setCorrectionChoice("reported_taken")}/>{tr(locale,"Reported taken")}</label>
          <label><input type="radio" name="status" value="reported_not_taken" checked={correctionChoice === "reported_not_taken"} onChange={() => setCorrectionChoice("reported_not_taken")}/>{tr(locale,"Reported not taken")}</label>
        </fieldset>
        {accountReporter ? <><input type="hidden" name="reporterType" value="patient"/><p className="care-disclaimer">{tx("This report will use your signed-in caregiver account as the reporter.")}</p></> : <fieldset className="reporter-choice"><legend>{tx("Who is correcting this report?")}</legend>
          <label><input type="radio" name="reporterType" value="patient" required checked={reporter === "patient"} onChange={() => { setReporter("patient"); setHelperName(""); }}/>{patientName} {tx("is correcting")}</label>
          <label><input type="radio" name="reporterType" value="helper" checked={reporter === "helper"} onChange={() => setReporter("helper")}/>{tx("A family helper is correcting")}</label>
          {reporter === "helper" && <label className="auth-field"><span>{tx("Helper’s name (optional)")}</span><input name="helperName" value={helperName} onChange={event => setHelperName(event.target.value)} maxLength={60}/></label>}
        </fieldset>}
        <p className="care-disclaimer">{tx("A correction is saved to the care history. Any stock adjustment changes the displayed stock estimate.")}</p>
        <button className="auth-button" type="submit" disabled={correcting || (!accountReporter && reporter === null)}>{correcting ? tx("Saving correction…") : tx("Confirm correction")}</button>
      </form>}
      {correctionState?.error && <p className="auth-error" role="alert">{trError(locale,correctionState.error)}</p>}
      {correctionState?.success && <p className="care-success" role="status">{tr(locale,correctionState.success)}</p>}
    </>}
  </div>;
  function startVoice() {
    const browserWindow = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
    const SpeechRecognition = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if (!SpeechRecognition) { setVoiceMessage(locale === "hi" ? "इस ब्राउज़र में आवाज़ इनपुट उपलब्ध नहीं है। रिपोर्ट स्वयं चुनें।" : "Voice input is not supported in this browser. Choose a report manually."); return; }
    try {
      const recognition = new SpeechRecognition();
      recognition.lang = locale === "en" ? navigator.language || "en-IN" : getLanguageOption(locale).tag;
      recognition.interimResults = false;
      recognition.continuous = false;
      recognition.onresult = (event) => {
        const words = String(event.results[0]?.[0]?.transcript || "").trim();
        const normalized = words.toLowerCase().replace(/[’']/g, "'");
        // Match the exact localized labels shown on screen, in addition to common
        // English and Hindi phrases. Recognition still only suggests a choice;
        // the user must review and submit it explicitly.
        const spokenNotTaken = tr(locale, "I did not take this medicine").toLocaleLowerCase();
        const spokenTaken = tr(locale, "I took this medicine").toLocaleLowerCase();
        setTranscript(words);
        if (normalized.includes(spokenNotTaken) || /\b(not taken|haven't taken|have not taken|didn't take|did not take|missed it|skipped it)\b/.test(normalized) || /नहीं\s*(ली|लिया|ले पाया)|छूट\s*गई/.test(normalized)) {
          setChoice("reported_not_taken"); setVoiceMessage(tr(locale, "Voice report needs your review before saving."));
        } else if (normalized.includes(spokenTaken) || /\b(taken|took it|have taken|had it)\b/.test(normalized) || /ले\s*ली|ली\s*है|दवा\s*ली/.test(normalized)) {
          setChoice("reported_taken"); setVoiceMessage(tr(locale, "Voice report needs your review before saving."));
        } else {
          setChoice(null); setVoiceMessage(tr(locale, "Voice could not choose a report. Use one of the buttons below."));
        }
      };
      recognition.onerror = () => { setListening(false); setVoiceMessage(locale === "hi" ? "आवाज़ दर्ज नहीं हो सकी। आप रिपोर्ट स्वयं चुन सकते हैं।" : "Voice input could not be captured. You can choose a report manually."); };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setTranscript(""); setChoice(null); setVoiceMessage(locale === "hi" ? "सुन रहे हैं… “दवा ले ली” या “दवा नहीं ली” कहें।" : "Listening… say “taken” or “not taken.”"); setListening(true);
      recognition.start();
    } catch { setListening(false); setVoiceMessage(locale === "hi" ? "आवाज़ इनपुट शुरू नहीं हुआ। रिपोर्ट स्वयं चुनें।" : "Could not start voice input. Choose a report manually."); }
  }
  return <div className="dose-action-wrap"><div className="dose-actions" aria-label={tr(locale, "Choose what happened with this dose")}>
    <button className="auth-button dose-taken" type="button" disabled={pending} onClick={() => { setChoice("reported_taken"); setVoiceMessage(""); }}>{tr(locale, "I took this medicine")}</button>
    <button className="text-button dose-not-taken" type="button" disabled={pending} onClick={() => { setChoice("reported_not_taken"); setVoiceMessage(""); }}>{tr(locale, "I did not take this medicine")}</button>
    <button className="text-button" type="button" disabled={pending || listening} onClick={startVoice}>{listening ? (locale === "hi" ? "सुन रहा है…" : "Listening…") : tr(locale, "Use voice")}</button>
    <button className="text-button need-help-button" type="button" aria-expanded={helpOpen} onClick={() => { const next = !helpOpen; if (next) { recognitionRef.current?.stop(); setChoice(null); setTranscript(""); setReporter(null); setVoiceMessage(""); } setHelpOpen(next); }}>{tr(locale, "I need help")}</button>
  </div>
  {helpOpen && <div className="dose-help-panel" role="status"><strong>{tr(locale, "No dose report has been saved.")}</strong><p>{tr(locale, "Not sure what happened? Do not save a report. Ask a family helper.")}</p><button className="text-button" type="button" onClick={() => setHelpOpen(false)}>{tr(locale, "Close help")}</button></div>}
  {voiceMessage && <p className="care-disclaimer" role="status">{voiceMessage}</p>}
  {transcript && <p className="care-disclaimer"><strong>{locale === "hi" ? "सुना गया:" : "Heard:"}</strong> “{transcript}”</p>}
  {choice && <form className="dose-actions" action={formAction}>
    <input type="hidden" name="doseEventId" value={doseEventId} />
    <input type="hidden" name="status" value={choice} />
    {accountReporter ? <><input type="hidden" name="reporterType" value="patient"/><p className="care-disclaimer">{tr(locale, "This report will use your signed-in caregiver account as the reporter.")}</p></> : <fieldset className="reporter-choice"><legend>{locale === "hi" ? "इस फ़ोन का उपयोग करके रिपोर्ट कौन दर्ज कर रहा है?" : "Who is using this phone to record this dose?"}</legend>
      <label><input type="radio" name="reporterType" value="patient" required checked={reporter === "patient"} onChange={() => { setReporter("patient"); setHelperName(""); }} /> {locale === "hi" ? `${patientName} स्वयं दर्ज कर रहे हैं` : `${patientName} is recording`}</label>
      <label><input type="radio" name="reporterType" value="helper" checked={reporter === "helper"} onChange={() => setReporter("helper")} /> {tr(locale, "A family helper is recording")}</label>
      {reporter === "helper" && <label className="auth-field"><span>{locale === "hi" ? "मदद करने वाले का नाम (वैकल्पिक)" : "Helper’s name (optional)"}</span><input name="helperName" value={helperName} onChange={event => setHelperName(event.target.value)} maxLength={60} autoComplete="name" /></label>}
      <p className="care-disclaimer">{tr(locale, "This name is self-reported and not verified. The account that saved this report is also recorded.")}</p>
    </fieldset>}
    <p className="care-disclaimer">{locale === "hi" ? "समीक्षा करें:" : "Review:"} <strong>{locale === "hi" ? (choice === "reported_taken" ? "ली गई" : "नहीं ली गई") : (choice === "reported_taken" ? "Taken" : "Not taken")}</strong>. {locale === "hi" ? "इस रिपोर्ट को सहेजने के लिए पुष्टि करें।" : "Confirm to save this report."}</p>
    <button className="auth-button" type="submit" disabled={pending || (!accountReporter && reporter === null)}>{pending ? (locale === "hi" ? "सहेज रहे हैं…" : "Saving…") : tr(locale,"Confirm and save report")}</button>
    <button className="text-button" type="button" disabled={pending} onClick={() => { recognitionRef.current?.stop(); setChoice(null); setTranscript(""); setVoiceMessage(""); }}>{tr(locale,"Cancel")}</button>
  </form>}
  {state?.error && <p className="auth-error dose-error" role="alert">{trError(locale,state.error)}</p>}{state?.success && <p className="care-success dose-success" role="status">{tr(locale,state.success)}</p>}
    <p className="care-disclaimer">{locale === "hi" ? "आवाज़ केवल रिपोर्ट का सुझाव देती है। सहेजने से पहले सुनाई गई बात और चुनी रिपोर्ट जाँचें। ब्राउज़र और भाषा के अनुसार आवाज़ पहचान उपलब्धता बदल सकती है; बोली गई बात आपके ब्राउज़र प्रदाता द्वारा प्रोसेस हो सकती है।" : "Voice only suggests a report. Check the transcript and choice before saving. Voice recognition support varies by browser and language; your browser provider may process speech."}</p></div>;
}
