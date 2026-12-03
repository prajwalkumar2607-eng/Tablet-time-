"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getLanguageOption, type Locale } from "@/lib/locales";

type RecognitionResultEvent = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type RecognitionInstance = {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((event: RecognitionResultEvent) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
  start: () => void; stop: () => void;
};
type RecognitionWindow = Window & { SpeechRecognition?: new () => RecognitionInstance; webkitSpeechRecognition?: new () => RecognitionInstance };

function helpAnswer(question: string, locale: Locale) {
  const q = question.toLocaleLowerCase();
  const hi = locale === "hi";
  const has = (...words: string[]) => words.some((word) => q.includes(word));
  if (has("emergency", "urgent", "severe pain", "can't breathe", "cannot breathe", "आपात", "सांस नहीं", "बहुत तेज़ दर्द")) {
    return hi ? "Tablet Time आपात सेवा नहीं है। तुरंत मदद के लिए अपने स्थानीय आपातकालीन नंबर पर कॉल करें या पास के अस्पताल जाएँ।" : "Tablet Time is not an emergency service. For urgent help, call your local emergency number or go to a nearby hospital.";
  }
  if (has("symptom", "symptoms", "side effect", "side effects", "diagnos", "medicine dose", "missed dose", "miss a dose", "should i take", "should we take", "medicine safe", "दुष्प्रभाव", "लक्षण", "खुराक कितनी", "खुराक छूट", "दवा लेनी चाहिए", "कौन सी दवा", "दर्द", "बुखार")) {
    return hi ? "मैं बीमारी या दवा के बारे में सलाह नहीं दे सकता। दवा की सही जानकारी के लिए डॉक्टर या फ़ार्मासिस्ट से पूछें। अगर यह आपात स्थिति है, स्थानीय आपातकालीन सेवा से संपर्क करें।" : "I can’t give medical advice or tell you what dose to take. Ask the prescriber or a pharmacist about symptoms, side effects, or a missed dose. For an emergency, contact local emergency services.";
  }
  if (has("share", "caregiver", "invite", "family access", "साझा", "देखभालकर्ता", "निमंत्रण")) return hi ? "परिवार की पहुँच खोलें। परिवार का मददगार जोड़ें, फिर चुनें कि वह समय-सारणी, रिपोर्ट, स्टॉक, अपॉइंटमेंट या रिकॉर्ड में से क्या देख सकता है। आप बाद में पहुँच रोक सकते हैं।" : "Open Family access. Add a caregiver, then choose whether they can see the schedule, dose reports, stock, appointments, or records. You can stop sharing later.";
  if (has("switch", "change person", "another profile", "profile", "who is open", "दूसरी प्रोफ़ाइल", "प्रोफ़ाइल बदल", "किसकी प्रोफ़ाइल")) return hi ? "ऊपर व्यक्ति का नाम देखें। दूसरा देखभाल प्लान खोलने के लिए प्रोफ़ाइल चुनें और नाम की पुष्टि करें। PIN लगा है तो उसे दर्ज करें।" : "Check the person’s name at the top. Choose a profile to open another care plan, then confirm the name. Enter that person’s PIN if one is set.";
  if (has("remind", "alarm", "notification", "reminder", "रिमाइंडर", "अलार्म", "याद दिला")) return hi ? "ब्राउज़र रिमाइंडर तभी काम करते हैं जब देखभाल योजना खुली हो। पेज बंद होने पर रिमाइंडर अभी चालू नहीं हैं। आप आज की समय-सारणी प्रिंट कर सकते हैं या फ़ोन की Clock ऐप में अलार्म लगा सकते हैं।" : "Browser reminders work only while the care plan is open. Closed-page reminders are not enabled. You can print today’s schedule or ask a family helper to set alarms in the phone’s Clock app.";
  if (has("taken", "report", "dose", "medicine", "दवा", "खुराक", "ली गई", "नहीं ली")) return hi ? "पहले सही व्यक्ति और दवा देखें। दवा लेने के बाद ‘मैंने यह दवा ले ली’ चुनें। अगर नहीं ली या आप निश्चित नहीं हैं, सही विकल्प चुनें या मदद माँगें। रिपोर्ट वही बताती है जो किसी ने दर्ज किया।" : "Check the person and medicine first. After taking it, choose ‘I took this medicine.’ If it was not taken or you are unsure, choose the accurate option or ask for help. A report records what someone entered.";
  if (has("stock", "quantity", "refill", "स्टॉक", "मात्रा", "फिर से भर")) return hi ? "स्टॉक एक अनुमान है। रिपोर्ट दर्ज करने के बाद इसे दवा के डिब्बे में बची मात्रा से मिलाएँ। परिवार का मददगार दवा सूची में स्टॉक बदल सकता है।" : "Stock is an estimate. Reconcile it with the amount in the medicine container. A family helper can record a stock change in the medicine list.";
  if (has("appointment", "visit", "doctor visit", "अपॉइंटमेंट", "मुलाक़ात", "डॉक्टर की तारीख")) return hi ? "अपॉइंटमेंट भाग में तारीख और समय देखें। समय मरीज़ की प्रोफ़ाइल के समय क्षेत्र में दिखता है। परिवार का मददगार मुलाक़ात की जानकारी प्रिंट कर सकता है।" : "Open Appointments to view the visit date and time. Times use the patient profile’s time zone. A family helper can print a visit sheet.";
  if (has("record", "document", "prescription", "report file", "रिकॉर्ड", "दस्तावेज़", "पर्ची", "जाँच रिपोर्ट")) return hi ? "चिकित्सा रिकॉर्ड भाग में फ़ाइल जोड़ें। स्कैन से निकला पाठ अपलोड से पहले जाँचें और चाहें तो हटाएँ। रिकॉर्ड सिर्फ़ आपकी चुनी हुई साझा अनुमति के अनुसार दिखते हैं।" : "Open Medical records to add a file. Review text extracted from an image before upload, and remove it if you prefer. Caregivers see records only when you allow that sharing.";
  if (has("export", "download my data", "copy of my data", "डेटा डाउनलोड", "जानकारी डाउनलोड")) return hi ? "खाता सेटिंग में ‘मेरी जानकारी डाउनलोड करें’ चुनें। ZIP फ़ाइल में निजी जानकारी और चिकित्सा फ़ाइलें हो सकती हैं। इसे सुरक्षित रखें, खासकर साझा फ़ोन पर।" : "In account settings, choose ‘Download my account data.’ The ZIP may contain private details and medical files. Keep it somewhere safe, especially on a shared phone.";
  return hi ? "मैं Tablet Time का उपयोग समझा सकता हूँ। दवा सूची, रिपोर्ट, रिमाइंडर, परिवार की पहुँच, अपॉइंटमेंट या रिकॉर्ड के बारे में पूछें। बीमारी या इलाज के सवाल डॉक्टर या फ़ार्मासिस्ट से पूछें।" : "I can explain how to use Tablet Time. Ask about medicines, reports, reminders, family access, appointments, or records. Ask a doctor or pharmacist about illness or treatment.";
}

export function AccessibleCareControls({ patientName, nextDose, profileId, scheduleShared = true, defaultGuided = false, locale }: { patientName: string; nextDose: string; profileId: string; scheduleShared?: boolean; defaultGuided?: boolean; locale: Locale }) {
  const [simple, setSimple] = useState(false);
  const [guided, setGuided] = useState(false);
  const [message, setMessage] = useState("");
  const [question, setQuestion] = useState("");
  const [helpReply, setHelpReply] = useState("");
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef<RecognitionInstance | null>(null);
  const simpleViewKey = `tablet-time-simple-view:${profileId}`;
  const guidedViewKey = `tablet-time-one-dose-view:${profileId}`;
  useEffect(() => {
    let enabled = false;
    let savedGuided: string | null = null;
    try { enabled = localStorage.getItem(simpleViewKey) === "on"; savedGuided = localStorage.getItem(guidedViewKey); }
    catch { /* Keep the default view usable when browser storage is blocked. */ }
    const guidedEnabled = savedGuided === null ? defaultGuided : savedGuided === "on";
    if (savedGuided === null && defaultGuided) { try { localStorage.setItem(guidedViewKey, "on"); } catch { /* Keep this choice for the current page only. */ } }
    setSimple(enabled);
    setGuided(guidedEnabled);
    document.documentElement.classList.toggle("simple-care-mode", enabled);
    return () => { document.documentElement.classList.remove("simple-care-mode"); };
  }, [defaultGuided, simpleViewKey, guidedViewKey]);
  useEffect(() => {
    if (window.location.hash !== "#care-help-assistant") return;
    const panel = document.getElementById("care-help-assistant");
    if (panel instanceof HTMLDetailsElement) panel.open = true;
  }, []);
  useEffect(() => {
    const pendingCard = guided && nextDose
      ? Array.from(document.querySelectorAll<HTMLElement>(".care-dose-card")).find((card) => card.querySelector(".dose-status.pending"))
      : undefined;
    document.documentElement.classList.toggle("guided-dose-mode", guided && scheduleShared);
    document.querySelectorAll<HTMLElement>(".care-dose-card").forEach((card) => card.classList.remove("guided-next-dose"));
    pendingCard?.classList.add("guided-next-dose");
    return () => {
      document.documentElement.classList.remove("guided-dose-mode");
      document.querySelectorAll<HTMLElement>(".care-dose-card").forEach((card) => card.classList.remove("guided-next-dose"));
    };
  }, [guided, nextDose, scheduleShared]);
  useEffect(() => {
    const returnToSimpleView = () => {
      if (document.visibilityState !== "hidden") return;
      setGuided(defaultGuided);
      document.documentElement.classList.toggle("guided-dose-mode", defaultGuided && scheduleShared);
      try { localStorage.setItem(guidedViewKey, defaultGuided ? "on" : "off"); } catch { /* The safe default still applies to this open page. */ }
    };
    document.addEventListener("visibilitychange", returnToSimpleView);
    return () => document.removeEventListener("visibilitychange", returnToSimpleView);
  }, [defaultGuided, guidedViewKey, scheduleShared]);
  function toggle() {
    const next = !simple;
    setSimple(next);
    try { localStorage.setItem(simpleViewKey, next ? "on" : "off"); } catch { /* The view still changes for this visit. */ }
    document.documentElement.classList.toggle("simple-care-mode", next);
  }
  function toggleGuided() {
    const next = !guided;
    setGuided(next);
    try { localStorage.setItem(guidedViewKey, next ? "on" : "off"); } catch { /* The view still changes for this visit. */ }
    document.querySelectorAll<HTMLElement>(".care-dose-card").forEach((card) => card.classList.remove("guided-next-dose"));
    if (next) {
      const nextCard = Array.from(document.querySelectorAll<HTMLElement>(".care-dose-card")).find((card) => card.querySelector(".dose-status.pending"));
      nextCard?.classList.add("guided-next-dose");
      document.documentElement.classList.toggle("guided-dose-mode", scheduleShared);
    } else {
      document.documentElement.classList.remove("guided-dose-mode");
    }
  }
  function readNextDose() {
    if (!("speechSynthesis" in window)) { setMessage(locale === "hi" ? "इस ब्राउज़र में आवाज़ पढ़ना उपलब्ध नहीं है।" : "Read aloud is not supported in this browser."); return; }
    window.speechSynthesis.cancel();
    const text = locale === "hi" ? `${patientName} के लिए अगली दवा। ${nextDose || "आज कोई खुराक निर्धारित नहीं है।"}` : `Next medicine for ${patientName}. ${nextDose || "There are no doses scheduled today."}`;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale === "hi" ? getLanguageOption(locale).tag : "en-IN";
    utterance.onend = () => setMessage("");
    window.speechSynthesis.speak(utterance);
    setMessage(locale === "hi" ? "अगली खुराक पढ़ी जा रही है।" : "Reading the next dose aloud.");
  }
  function readHowTo() {
    if (!("speechSynthesis" in window)) { setMessage(locale === "hi" ? "इस ब्राउज़र में आवाज़ पढ़ना उपलब्ध नहीं है। नीचे दिए गए आसान निर्देश देखें या परिवार के किसी भरोसेमंद सदस्य से मदद लें।" : "Read aloud is not supported in this browser. Use the short instructions below or ask someone you trust to help."); return; }
    window.speechSynthesis.cancel();
    const text = locale === "hi"
      ? "Tablet Time इस्तेमाल करने का तरीका। पहले देखभाल योजना में आज का समय देखें। दवा लेने के बाद, ली गई चुनें। अगर दवा नहीं ली, तो नहीं ली गई चुनें। सही व्यक्ति की प्रोफ़ाइल खोलें। आप परिवार के किसी भरोसेमंद सदस्य से मदद ले सकते हैं। यह ऐप दर्ज की गई बात दिखाता है, दवा लेने की पुष्टि नहीं करता।"
      : "How to use Tablet Time. First, check today’s time on the care plan. After the medicine is taken, choose Taken. If it was not taken, choose Not taken. Make sure the correct person’s profile is open. You can ask someone you trust in your family to help. The app records what was entered; it does not verify that medicine was taken.";
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = locale === "hi" ? getLanguageOption(locale).tag : "en-IN";
    utterance.onend = () => setMessage("");
    window.speechSynthesis.speak(utterance);
    setMessage(locale === "hi" ? "देखभाल योजना के निर्देश पढ़े जा रहे हैं।" : "Care plan instructions are being read aloud.");
  }
  function stopReading() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setMessage(locale === "hi" ? "आवाज़ पढ़ना रोक दिया गया।" : "Read aloud stopped.");
  }
  function askHelper(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reply = helpAnswer(question, locale);
    setHelpReply(reply);
    setMessage("");
    if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(reply);
      utterance.lang = locale === "hi" ? getLanguageOption(locale).tag : "en-IN";
      window.speechSynthesis.speak(utterance);
    }
  }
  useEffect(() => () => { recognitionRef.current?.stop(); if ("speechSynthesis" in window) window.speechSynthesis.cancel(); }, []);
  function listenForQuestion() {
    const SpeechRecognition = (window as RecognitionWindow).SpeechRecognition || (window as RecognitionWindow).webkitSpeechRecognition;
    if (!SpeechRecognition) { setMessage(locale === "hi" ? "इस ब्राउज़र में आवाज़ से सवाल पूछना उपलब्ध नहीं है। नीचे सवाल लिखें।" : "Voice questions are not supported in this browser. Type your question below."); return; }
    const recognition = new SpeechRecognition();
    recognition.lang = locale === "en" ? navigator.language || "en-IN" : getLanguageOption(locale).tag;
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const spoken = event.results[0]?.[0]?.transcript || "";
      if (spoken) setQuestion(spoken);
      setMessage(spoken ? (locale === "hi" ? "सवाल सुन लिया। उत्तर पाने के लिए ‘जवाब सुनें’ चुनें।" : "Question heard. Choose ‘Get an answer’ to hear the guidance.") : (locale === "hi" ? "सवाल समझ नहीं आया। इसे लिखकर देखें।" : "I could not understand. Try typing the question."));
    };
    recognition.onerror = () => { setMessage(locale === "hi" ? "आवाज़ काम नहीं कर रही। सवाल लिखकर देखें।" : "Voice input is unavailable. Try typing your question."); setListening(false); };
    recognition.onend = () => { setListening(false); recognitionRef.current = null; };
    recognitionRef.current = recognition;
    setListening(true);
    setMessage(locale === "hi" ? "सुन रहा हूँ। अपना सवाल बोलें।" : "Listening. Say your question.");
    try { recognition.start(); } catch { setListening(false); setMessage(locale === "hi" ? "आवाज़ शुरू नहीं हुई। सवाल लिखकर देखें।" : "Voice input could not start. Try typing your question."); }
  }
  return <div className="accessible-care-controls" aria-label={locale === "hi" ? "सुलभता विकल्प" : "Accessibility controls"}>
    <button className="text-button" type="button" aria-pressed={simple} onClick={toggle}>{simple ? (locale === "hi" ? "सामान्य दृश्य" : "Standard view") : (locale === "hi" ? "बड़ा और सरल दृश्य" : "Larger text and simpler view")}</button>
    {scheduleShared && <button className="text-button" type="button" aria-pressed={guided} onClick={toggleGuided}>{guided ? (locale === "hi" ? "पूरी समय-सारणी दिखाएँ" : "Show full schedule") : (locale === "hi" ? "केवल अगली खुराक दिखाएँ" : "Show only the next dose")}</button>}
    {scheduleShared && <button className="action-button" type="button" onClick={readNextDose}>{locale === "hi" ? "अगली खुराक सुनें" : "Hear next dose"}</button>}
    <button className="text-button" type="button" onClick={readHowTo}>{locale === "hi" ? "निर्देश सुनें" : "Hear how to use this page"}</button>
    {message && <button className="text-button" type="button" onClick={stopReading}>{locale === "hi" ? "पढ़ना रोकें" : "Stop reading"}</button>}
    <details className="care-help-assistant" id="care-help-assistant">
      <summary>{locale === "hi" ? "आवाज़ या लिखकर मदद पूछें" : "Ask for help by voice or text"}</summary>
      <p>{locale === "hi" ? "यह मुफ़्त, पहले से तैयार मार्गदर्शन है। लिखे हुए सवाल Tablet Time को नहीं भेजे जाते और सहेजे नहीं जाते। निजी चिकित्सा जानकारी न लिखें। आवाज़ पहचानना ब्राउज़र की सुविधा है; ब्राउज़र उसे कैसे संसाधित करता है, यह उसकी गोपनीयता सेटिंग पर निर्भर करता है।" : "This is free, built-in guidance about using the app. Typed questions are not sent to Tablet Time or saved. Do not enter private medical details. Voice recognition is provided by your browser; how it processes speech depends on its privacy settings."}</p>
      <form onSubmit={askHelper} className="care-help-form">
        <label className="auth-field"><span>{locale === "hi" ? "आपको किस चीज़ में मदद चाहिए?" : "What do you need help with?"}</span><input value={question} onChange={(event) => setQuestion(event.target.value)} maxLength={240} placeholder={locale === "hi" ? "जैसे, दवा की रिपोर्ट कैसे दर्ज करें?" : "For example, how do I report a dose?"} /></label>
        <div className="care-help-actions"><button className="action-button" type="submit" disabled={!question.trim()}>{locale === "hi" ? "जवाब सुनें" : "Get an answer"}</button><button className="text-button" type="button" onClick={listenForQuestion} disabled={listening}>{listening ? (locale === "hi" ? "सुन रहा हूँ…" : "Listening…") : (locale === "hi" ? "सवाल बोलें" : "Speak a question")}</button></div>
      </form>
      {helpReply && <div className="care-help-reply" role="status"><strong>{locale === "hi" ? "यह रहा जवाब" : "Here is the guidance"}</strong><p>{helpReply}</p></div>}
      {message && <p className="care-disclaimer" role="status">{message}</p>}
    </details>
    <p className="care-disclaimer accessible-help-copy">{locale === "hi" ? "पहले सही व्यक्ति की प्रोफ़ाइल देखें। दवा लेने के बाद “ली गई” चुनें। मदद चाहिए तो परिवार के भरोसेमंद सदस्य से साथ में देखने को कहें।" : "Check the correct person’s profile first. After taking a medicine, choose “Taken.” If you want help, ask someone you trust in your family to go through the plan with you."}</p>
    {defaultGuided && <p className="care-disclaimer accessible-help-copy">{locale === "hi" ? "यह स्क्रीन छिपाने पर सरल अगली-खुराक दृश्य वापस आ जाएगा।" : "The simple next-dose view returns when this screen is hidden."}</p>}
    {!scheduleShared && <p className="care-disclaimer accessible-help-copy" role="status">{locale === "hi" ? "इस प्रोफ़ाइल की दवा-सूची आपके साथ साझा नहीं है। सही रिपोर्ट चुनने के लिए मरीज़ या परिवार के मददगार से कहें कि वे इसे साझा करें।" : "This profile’s medicine schedule is not shared with you. Ask the patient or a family helper to share it before choosing a dose report."}</p>}
    {guided && !nextDose && <p className="care-disclaimer accessible-help-copy" role="status">{locale === "hi" ? "आज आगे कोई पुष्टि बाकी खुराक नहीं है। पूरी समय-सारणी देखने के लिए ऊपर का बटन चुनें।" : "There are no unconfirmed doses left today. Choose “Show full schedule” to review the whole day."}</p>}
    {message && <span className="sr-only" role="status">{message}</span>}
  </div>;
}
