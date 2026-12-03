import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";
import { acceptInvitation } from "@/app/family/actions";
import { getDatabase } from "@/lib/database";

export const dynamic = "force-dynamic";
export default async function AcceptInvitation({searchParams}:{searchParams:Promise<{token?:string;error?:string}>}) {
 const params=await searchParams; const token=params.token||""; const {data}=await auth.getSession();
 if(!token) return <main className="page-shell"><section className="account-card"><h1>Invitation unavailable</h1><p>This link may be incomplete, expired, or already used.</p><Link href="/">Home</Link></section></main>;
 let invite:any=null; const sql=getDatabase(); if(sql){const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token));const hash=[...new Uint8Array(b)].map(v=>v.toString(16).padStart(2,"0")).join("");[invite]=await sql`SELECT invitee_email, role FROM public.care_group_members WHERE token_hash=${hash} AND status='pending' AND expires_at>now()`;}
 if(!invite) return <main className="page-shell"><section className="account-card"><h1>Invitation expired</h1><p>Ask the patient to create a new link.</p></section></main>;
 if(!data?.user) redirect(`/auth/sign-in?returnTo=${encodeURIComponent(`/accept-invitation?token=${token}`)}`);
 const matches=String(data.user.email||"").toLowerCase()===String(invite.invitee_email).toLowerCase();
 return <main className="page-shell"><section className="account-card"><p className="eyebrow">CARE CIRCLE INVITATION</p><h1>Join the care circle</h1><p>Invitation for <strong>{String(invite.invitee_email)}</strong> as a {String(invite.role).replace("_"," ")}.</p>{params.error&&<p className="auth-error">Invitation could not be accepted.</p>}{matches?<form action={acceptInvitation}><input type="hidden" name="token" value={token}/><button className="action-button">Accept invitation</button></form>:<p>Sign in with the invited email address to accept this invitation.</p>}</section></main>;
}
