"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { Locale } from "@/lib/i18n";
import { addEmergencyContact, deleteEmergencyContact, setPrimaryEmergencyContact, updateEmergencyContact, type EmergencyContactInput } from "./emergency-actions";

export type EmergencyContact = { id: string; name: string; relationship: string; phone_number: string; is_primary: boolean };

export function EmergencyContacts({ contacts, available, locale, canManage = true }: { contacts: EmergencyContact[]; available: boolean; locale: Locale; canManage?: boolean }) {
  const [name, setName] = useState(""); const [relationship, setRelationship] = useState(""); const [phoneNumber, setPhoneNumber] = useState("");
  const [editingId, setEditingId] = useState(""); const [feedback, setFeedback] = useState(""); const [feedbackError, setFeedbackError] = useState(false); const [pending, startTransition] = useTransition();
  const router = useRouter(); const hi = locale === "hi";
  function run(action: () => Promise<{ error?: string; success?: string }>, successText: string, onSuccess?: () => void) {
    setFeedback(""); setFeedbackError(false);
    startTransition(async () => {
      const result = await action();
      const errorMessages: Record<string, string> = {
        "We could not update emergency contacts. Ask your family helper to check the connection and try again.": "संपर्क अभी बदले नहीं जा सके। परिवार के मददगार से कनेक्शन जाँचकर फिर कोशिश करने को कहें।",
        "Only the patient can manage emergency contacts.": "केवल परिवार खाता मालिक इन संपर्कों को बदल सकता है।",
        "Enter a contact name from 2 to 80 characters.": "संपर्क का नाम 2 से 80 अक्षरों में लिखें।",
        "Relationship must be 60 characters or fewer.": "रिश्ते का नाम 60 अक्षरों से छोटा रखें।",
        "Enter a full international number, such as +14155550123.": "देश कोड सहित पूरा फ़ोन नंबर लिखें, जैसे +91 98765 43210।",
        "You can save up to 10 emergency contacts.": "आप अधिकतम 10 आपातकालीन संपर्क सहेज सकते हैं।",
        "Could not save this contact. Check whether the phone number is already listed.": "संपर्क सहेजा नहीं जा सका। जाँचें कि यह फ़ोन नंबर पहले से सूची में तो नहीं है।",
        "Could not update this contact. Check whether the phone number is already listed.": "संपर्क बदला नहीं जा सका। जाँचें कि यह फ़ोन नंबर पहले से सूची में तो नहीं है।",
        "That contact could not be found.": "यह संपर्क नहीं मिला। पेज फिर खोलकर प्रयास करें।",
        "Could not change the primary contact.": "मुख्य संपर्क नहीं बदला जा सका। फिर कोशिश करें।",
        "Could not remove this contact.": "संपर्क हटाया नहीं जा सका। फिर कोशिश करें।",
      };
      const error = result.error ? (hi ? errorMessages[result.error] || "यह काम पूरा नहीं हो सका। परिवार के मददगार से मदद लें।" : result.error) : "";
      setFeedbackError(Boolean(result.error)); setFeedback(error || (hi ? successText : result.success || successText));
      if (!result.error) { onSuccess?.(); router.refresh(); }
    });
  }
  function add(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const contact: EmergencyContactInput = { name, relationship, phoneNumber };
    run(() => addEmergencyContact(contact), hi ? "आपातकालीन संपर्क सहेजा गया।" : "Emergency contact saved.", () => { setName(""); setRelationship(""); setPhoneNumber(""); });
  }
  function saveEdit(event: React.FormEvent<HTMLFormElement>, id: string) {
    event.preventDefault(); const data = new FormData(event.currentTarget);
    const contact = { name: String(data.get("name") || ""), relationship: String(data.get("relationship") || ""), phoneNumber: String(data.get("phoneNumber") || "") };
    run(() => updateEmergencyContact(id, contact), hi ? "संपर्क अपडेट किया गया।" : "Emergency contact updated.", () => setEditingId(""));
  }
  function remove(id: string) {
    if (!window.confirm(hi ? "क्या आप यह आपातकालीन संपर्क हटाना चाहते हैं?" : "Remove this emergency contact?")) return;
    run(() => deleteEmergencyContact(id), hi ? "संपर्क हटाया गया।" : "Emergency contact removed.");
  }
  return <section className="care-panel emergency-contacts" aria-labelledby="emergency-contacts-title">
    <div className="care-section-heading"><div><h2 id="emergency-contacts-title">{hi ? "आपातकालीन संपर्क" : "Emergency contacts"}</h2><p>{hi ? "ज़रूरत पड़ने पर कॉल करने के लिए विश्वसनीय लोगों को सहेजें।" : "Save trusted people to call if you need help."}</p></div></div>
    {!available ? <p className="care-empty">{hi ? "आपातकालीन संपर्क अभी उपलब्ध नहीं हैं। परिवार के मददगार से इसे जाँचने को कहें।" : "Emergency contacts are not available right now. Ask your family helper to check this."}</p> : <>
      {contacts.length > 0 && <div className="emergency-contact-list">{contacts.map((contact) => <article className="emergency-contact-card" key={contact.id}>
        {editingId === contact.id ? <form className="care-form emergency-edit-form" onSubmit={(event) => saveEdit(event, contact.id)}>
          <label className="auth-field"><span>{hi ? "नाम" : "Name"}</span><input name="name" required minLength={2} maxLength={80} defaultValue={contact.name} /></label>
          <label className="auth-field"><span>{hi ? "संबंध" : "Relationship"}</span><input name="relationship" maxLength={60} defaultValue={contact.relationship} /></label>
          <label className="auth-field"><span>{hi ? "फोन नंबर (अंतरराष्ट्रीय प्रारूप)" : "Phone number (international format)"}</span><input name="phoneNumber" type="tel" required maxLength={25} defaultValue={contact.phone_number} /></label>
          <div className="emergency-actions"><button className="action-button" type="submit" disabled={pending}>{hi ? "संपर्क सहेजें" : "Save contact"}</button><button className="text-button" type="button" disabled={pending} onClick={() => setEditingId("")}>{hi ? "रद्द करें" : "Cancel"}</button></div>
        </form> : <>
          <div className="emergency-contact-copy"><div><h3>{contact.name}</h3>{contact.is_primary && <span className="emergency-primary">{hi ? "प्राथमिक संपर्क" : "Primary contact"}</span>}</div>{contact.relationship && <p>{contact.relationship}</p>}<a href={`tel:${contact.phone_number}`}>{contact.phone_number}</a></div>
          <div className="emergency-actions"><a className="action-button emergency-call" href={`tel:${contact.phone_number}`}>{hi ? "कॉल करें" : "Call"}</a>{canManage && !contact.is_primary && <button className="text-button" type="button" disabled={pending} onClick={() => run(() => setPrimaryEmergencyContact(contact.id), hi ? "प्राथमिक संपर्क अपडेट किया गया।" : "Primary contact updated.")}>{hi ? "प्राथमिक बनाएँ" : "Make primary"}</button>}{canManage && <button className="text-button" type="button" disabled={pending} onClick={() => setEditingId(contact.id)}>{hi ? "बदलें" : "Edit"}</button>}{canManage && <button className="text-button emergency-delete" type="button" disabled={pending} onClick={() => remove(contact.id)}>{hi ? "हटाएँ" : "Remove"}</button>}</div>
        </>}
      </article>)}</div>}
      {canManage && <form className="care-form emergency-add-form" onSubmit={add}>
        <h3>{hi ? "संपर्क जोड़ें" : "Add a contact"}</h3>
        <div className="care-form-grid"><label className="auth-field"><span>{hi ? "नाम" : "Name"}</span><input value={name} onChange={(event) => setName(event.target.value)} required minLength={2} maxLength={80} autoComplete="name" /></label><label className="auth-field"><span>{hi ? "संबंध (वैकल्पिक)" : "Relationship (optional)"}</span><input value={relationship} onChange={(event) => setRelationship(event.target.value)} maxLength={60} placeholder={hi ? "जैसे: जीवनसाथी" : "e.g. spouse"} /></label></div>
        <label className="auth-field"><span>{hi ? "फोन नंबर (अंतरराष्ट्रीय प्रारूप)" : "Phone number (international format)"}</span><input type="tel" value={phoneNumber} onChange={(event) => setPhoneNumber(event.target.value)} required maxLength={25} autoComplete="tel" placeholder="+14155550123"/><small>{hi ? "देश कोड सहित नंबर लिखें, जैसे +91 98765 43210।" : "Include the country code, for example +91 98765 43210."}</small></label>
        <button className="auth-button" type="submit" disabled={pending}>{pending ? (hi ? "सहेज रहे हैं…" : "Saving…") : (hi ? "आपातकालीन संपर्क जोड़ें" : "Add emergency contact")}</button>
      </form>}
    </>}
    {feedback && <p className={feedbackError ? "auth-error" : "care-success"} role={feedbackError ? "alert" : "status"}>{feedback}</p>}
    <p className="care-disclaimer">{hi ? "ये संपर्क परिवार की साझाकरण सेटिंग चालू होने पर जुड़े परिवार सदस्यों को दिखते हैं। Tablet Time आपातकालीन सेवा नहीं है और इन संपर्कों की निगरानी नहीं करता।" : "Joined family members can see these contacts when family record sharing is on. Tablet Time is not an emergency service and does not monitor these contacts."}</p>
  </section>;
}
