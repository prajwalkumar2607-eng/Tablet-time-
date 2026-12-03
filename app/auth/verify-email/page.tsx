import Link from "next/link";
import { VerifyEmailForm } from "./VerifyEmailForm";
export default async function VerifyEmailPage({searchParams}:{searchParams:Promise<{email?:string;returnTo?:string}>}){
 const p=await searchParams; const email=p.email||""; const returnTo=p.returnTo?.startsWith("/")&&!p.returnTo.startsWith("//")?p.returnTo:"/";
 return <main className="page-shell"><section className="account-card"><p className="eyebrow">SECURE YOUR ACCOUNT</p><h1>Verify your email</h1><p>{email?`Enter the code sent to ${email} to continue.`:"Enter your email and we’ll send a verification code."}</p><VerifyEmailForm email={email} returnTo={returnTo}/><p><Link href="/auth/sign-in">Back to sign in</Link></p></section></main>;
}
