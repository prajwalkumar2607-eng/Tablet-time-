"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { beginRecordUpload, completeRecordUpload, createMedicalRecordDownload, deleteMedicalRecord } from "./actions";
import type { Locale } from "@/lib/i18n";
import { tr } from "@/lib/translations";

export type MedicalRecordItem = { id: string; label: string; record_type: string; original_filename: string; file_size: number; extracted_text: string; created_at: string };
export type MedicalRecordAuditItem = { action: string; actor: string; created_at: string };

const typeLabels: Record<string,string> = { prescription: "Prescription", lab_result: "Lab result", visit_summary: "Visit summary", other: "Other" };
function formatBytes(bytes:number) { return bytes < 1024 * 1024 ? `${Math.max(1,Math.round(bytes/1024))} KB` : `${(bytes/(1024*1024)).toFixed(1)} MB`; }

export function MedicalRecordsPanel({ records, audit, canSee, canManage, locale = "en" }: { records: MedicalRecordItem[]; audit: MedicalRecordAuditItem[]; canSee: boolean; canManage: boolean; locale?: Locale }) {
  const router=useRouter(); const formRef=useRef<HTMLFormElement>(null); const fileRef=useRef<HTMLInputElement>(null); const [message,setMessage]=useState(""); const [ocrText,setOcrText]=useState(""); const [ocrBusy,setOcrBusy]=useState(false); const [pending,startTransition]=useTransition();
  async function extractText() {
    const file=fileRef.current?.files?.[0];
    if(!file){setMessage(say("Choose an image before extracting text."));return;}
    if(!["image/jpeg","image/png","image/webp"].includes(file.type)){setMessage(say("OCR currently works on JPG, PNG, or WebP images. PDF uploads are still available without OCR."));return;}
    setOcrBusy(true);setMessage(say("Reading image text in this browser…"));
    try {
      const {createWorker}=await import("tesseract.js");
      const worker=await createWorker("eng");
      try { const result=await worker.recognize(file);setOcrText(result.data.text.slice(0,10000));setMessage(say("Review and correct the extracted text before uploading.")); }
      finally { await worker.terminate(); }
    } catch { setMessage(say("OCR could not read this image. You can still upload the file and enter its name yourself.")); }
    finally { setOcrBusy(false); }
  }
  async function upload(event:React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage("");
    const form=event.currentTarget; const data=new FormData(form); const file=data.get("file");
    if(!(file instanceof File)||!file.size){setMessage(say("Choose a file to upload."));return;}
    if(file.size>10*1024*1024){setMessage(say("Choose a file up to 10 MB."));return;}
    startTransition(async()=>{
      try {
        const start=new FormData(); start.set("filename",file.name); start.set("contentType",file.type); start.set("size",String(file.size));
        const grant=await beginRecordUpload(start);
        if(!grant.uploadUrl||!grant.key||!grant.recordId||!grant.contentType){setMessage(say(grant.error||"Could not start the upload."));return;}
        const response=await fetch(grant.uploadUrl,{method:"PUT",headers:{"Content-Type":grant.contentType},body:file});
        if(!response.ok){setMessage(say("The file upload did not complete. Check your connection and retry."));return;}
        const complete=new FormData(); complete.set("recordId",grant.recordId); complete.set("key",grant.key); complete.set("contentType",grant.contentType); complete.set("filename",file.name); complete.set("label",String(data.get("label")||"")); complete.set("recordType",String(data.get("recordType")||"other")); complete.set("extractedText",String(data.get("extractedText")||""));
        const saved=await completeRecordUpload(complete);
        if(!saved.success){setMessage(say(saved.error||"We could not save the record."));return;}
        setMessage(say("Record uploaded to private storage.")); formRef.current?.reset(); setOcrText(""); router.refresh();
      } catch { setMessage(say("The upload failed. Check that private storage is configured and try again.")); }
    });
  }
  function download(id:string) { setMessage(""); startTransition(async()=>{const result=await createMedicalRecordDownload(id);if(result.url)window.location.assign(result.url);else setMessage(say(result.error||"Could not open this record."));}); }
  function remove(id:string) { if(!window.confirm(say("Delete this record permanently?")))return;setMessage("");startTransition(async()=>{const result=await deleteMedicalRecord(id);setMessage(result.success?say("Record deleted."):say(result.error||"Could not delete this record."));if(result.success)router.refresh();}); }

  const hindi = locale === "hi";
  const say = (text: string) => tr(locale, text);
  const localizedTypes: Record<string,string> = hindi ? { prescription:"नुस्खा", lab_result:"लैब परिणाम", visit_summary:"विज़िट सारांश", other:"अन्य" } : typeLabels;
  return <section className="care-panel records-panel" aria-labelledby="records-title">
    <div className="care-section-heading"><div><h2 id="records-title">{hindi ? "चिकित्सा रिकॉर्ड" : "Medical records"}</h2><p>{hindi ? "निजी फ़ाइलें केवल मरीज़ द्वारा अधिकृत लोगों के साथ साझा होती हैं।" : "Private files shared only with people the patient authorizes."}</p></div></div>
    {!canSee ? <div className="care-empty"><strong>{hindi ? "चिकित्सा रिकॉर्ड साझा नहीं किए गए हैं" : "Medical records are not shared"}</strong><p>{hindi ? "मरीज़ परिवार पहुँच सेटिंग में रिकॉर्ड साझा कर सकते हैं।" : "The patient can enable record sharing in family access settings."}</p></div> : records.length ? <div className="record-list">{records.map(record=><article className="record-card" key={record.id}><div className="record-file-icon" aria-hidden="true">{record.original_filename.toLowerCase().endsWith(".pdf")?"PDF":"IMG"}</div><div className="record-copy"><h3>{record.label}</h3><p>{localizedTypes[record.record_type]|| (hindi ? "चिकित्सा रिकॉर्ड" : "Medical record")} · {formatBytes(record.file_size)} · {new Date(record.created_at).toLocaleDateString(hindi ? "hi-IN" : "en", { timeZone: "UTC" })}</p><small>{record.original_filename}</small>{record.extracted_text&&<details className="record-text"><summary>{hindi ? "समीक्षित OCR टेक्स्ट" : "Reviewed OCR text"}</summary><pre>{record.extracted_text}</pre></details>}</div><div className="record-actions"><button className="text-button" type="button" disabled={pending} onClick={()=>download(record.id)}>{hindi ? "डाउनलोड" : "Download"}</button>{canManage&&<button className="text-button record-delete" type="button" disabled={pending} onClick={()=>remove(record.id)}>{hindi ? "हटाएँ" : "Delete"}</button>}</div></article>)}</div> : <div className="care-empty"><strong>{hindi ? "कोई रिकॉर्ड सहेजा नहीं गया" : "No records saved"}</strong><p>{hindi ? "नुस्खे, लैब परिणाम या विज़िट सारांश अपलोड करें।" : "Upload prescriptions, lab results, or visit summaries."}</p></div>}
    {canManage && <p className="care-disclaimer">{hindi ? "फ़ाइल के प्रकार और हस्ताक्षर जाँचे जाते हैं। वायरस स्कैनिंग और स्वतः डेटा-अवधि नीति कॉन्फ़िगर नहीं हैं। आप अपलोड की गई फ़ाइल को यहाँ से हटा सकते हैं। वास्तविक स्वास्थ्य रिकॉर्ड उपयोग करने से पहले गोपनीयता और सुरक्षा समीक्षा ज़रूरी है।" : "File type and signature are checked. Malware scanning and an automatic retention policy are not configured. You can delete uploaded files here. Complete a privacy and security review before using real health records."}</p>}
    {canManage&&<form className="care-form record-upload-form" ref={formRef} onSubmit={upload}><h3>{hindi ? "चिकित्सा रिकॉर्ड जोड़ें" : "Add a medical record"}</h3><label className="auth-field"><span>{hindi ? "रिकॉर्ड का नाम" : "Record name"}</span><input name="label" required maxLength={120} placeholder={hindi ? "जैसे: नवंबर की रक्त जाँच" : "e.g. Blood test results — November"}/></label><div className="care-form-grid"><label className="auth-field"><span>{hindi ? "रिकॉर्ड का प्रकार" : "Record type"}</span><select name="recordType"><option value="prescription">{localizedTypes.prescription}</option><option value="lab_result">{localizedTypes.lab_result}</option><option value="visit_summary">{localizedTypes.visit_summary}</option><option value="other">{localizedTypes.other}</option></select></label><label className="auth-field"><span>{hindi ? "फ़ाइल (PDF, JPG, PNG, WebP · अधिकतम 10 MB)" : "File (PDF, JPG, PNG, WebP · max 10 MB)"}</span><input ref={fileRef} name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" required/></label></div><button className="text-button ocr-button" type="button" disabled={ocrBusy||pending} onClick={extractText}>{ocrBusy?(hindi?"टेक्स्ट पढ़ा जा रहा है…":"Extracting text…"):(hindi?"छवि से टेक्स्ट निकालें":"Extract text from image")}</button><p className="care-disclaimer">{hindi ? "छवि OCR केवल अंग्रेज़ी में काम करता है और गलतियाँ कर सकता है। सावधानी से समीक्षा करें; यह चिकित्सा निर्देशों की व्याख्या या पुष्टि नहीं करता।" : "Image OCR is English-only and can make mistakes. Review it carefully; it does not interpret or verify medical instructions."}</p>{ocrText&&<><label className="auth-field ocr-review"><span>{hindi ? "निकाला गया टेक्स्ट — अपलोड से पहले समीक्षा और सुधार करें" : "Extracted text — review and correct before upload"}</span><textarea name="extractedText" value={ocrText} maxLength={10000} onChange={event=>setOcrText(event.target.value)} rows={6}/></label><button className="text-button" type="button" onClick={()=>setOcrText("")}>{hindi ? "निकाला गया टेक्स्ट हटाएँ" : "Remove extracted text"}</button></>}{message&&<p className="auth-hint" role="status">{message}</p>}<button className="auth-button" disabled={pending||ocrBusy}>{pending?(hindi?"सुरक्षित रूप से अपलोड हो रहा है…":"Uploading securely…"):(hindi?"निजी स्टोरेज में अपलोड करें":"Upload to private storage")}</button></form>}
    {canManage&&audit.length>0&&<details className="record-audit"><summary>{hindi ? "हाल की रिकॉर्ड गतिविधि" : "Recent record activity"}</summary><div>{audit.map((item,index)=><p key={`${item.created_at}-${index}`}><strong>{item.action.replaceAll("_"," ")}</strong><span>{item.actor} · {new Date(item.created_at).toLocaleString(hindi ? "hi-IN" : "en", { timeZone: "UTC" })} UTC</span></p>)}</div></details>}
    {!canManage&&canSee&&message&&<p className="auth-hint" role="status">{message}</p>}
    <p className="care-disclaimer">{hindi ? "फ़ाइलें कुछ समय के लिए उपलब्ध निजी लिंक से डाउनलोड होती हैं। ऐप की गोपनीयता और सुरक्षा समीक्षा पूरी होने तक वास्तविक स्वास्थ्य रिकॉर्ड अपलोड न करें।" : "Files download through short-lived private links. Do not upload real health records until the app has completed a production privacy and security review."}</p>
  </section>;
}
