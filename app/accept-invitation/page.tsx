import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { getDatabase } from "@/lib/database";
import { getLocale } from "@/lib/i18n";
import { AutoAcceptInvitation } from "./AutoAcceptInvitation";

export const dynamic = "force-dynamic";
export default async function AcceptInvitation({searchParams}:{searchParams:Promise<{token?:string;error?:string}>}) {
 const params=await searchParams; const token=params.token||""; const {data}=await auth.getSession();
 if(!token) return <main className="page-shell"><section className="account-card"><h1>Invitation unavailable</h1><p>This link may be incomplete, expired, or already used.</p><Link href="/">Home</Link></section></main>;
 let invite:any=null; const sql=getDatabase(); if(sql){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));const hash=[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");[invite]=await sql`SELECT invitee_email, role FROM public.care_group_members WHERE token_hash=${hash} AND status='pending' AND expires_at>now()`;}
 if(!invite) return <main className="page-shell"><section className="account-card"><h1>Invitation expired</h1><p>Ask the patient to create a new link.</p></section></main>;
 if(!data?.user) redirect(`/auth/sign-in?returnTo=${encodeURIComponent(`/accept-invitation?token=${token}`)}`);
 const matches=String(data.user.email||"").toLowerCase()===String(invite.invitee_email).toLowerCase();
 if(!data.user.emailVerified) redirect(`/auth/verify-email?email=${encodeURIComponent(String(data.user.email||""))}&returnTo=${encodeURIComponent(`/accept-invitation?token=${token}`)}`);
 const locale=await getLocale();
 return <main className="page-shell"><section className="account-card"><p className="eyebrow">{locale==="hi"?"परिवार का आमंत्रण":"FAMILY INVITATION"}</p><h1>{locale==="hi"?"परिवार की देखभाल योजना से जुड़ें":"Join your family care space"}</h1><p>{locale==="hi"?"आमंत्रण":"Invitation for"} <strong>{String(invite.invitee_email)}</strong>{locale==="hi"?" के लिए है।":"."}</p>{params.error&&<p className="auth-error">{locale==="hi"?"आमंत्रण स्वीकार नहीं हो सका। फिर प्रयास करें।":"The invitation could not be accepted. Try again."}</p>}{matches?<AutoAcceptInvitation token={token} locale={locale}/>:<p>{locale==="hi"?"आमंत्रण में दिए गए ईमेल से साइन इन करें।":"Sign in with the email address the invitation was sent to."}</p>}</section></main>;
}
