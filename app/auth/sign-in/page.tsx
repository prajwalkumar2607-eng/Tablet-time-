import { AuthForm } from "@/app/auth/AuthForm";
import { getLocale } from "@/lib/i18n";
import { auth } from "@/lib/auth/server";
import { redirect } from "next/navigation";

export default async function SignInPage({searchParams}:{searchParams:Promise<{returnTo?:string}>}) {
  const p=await searchParams; const returnTo=p.returnTo?.startsWith("/")&&!p.returnTo.startsWith("//")?p.returnTo:"/";
  const { data } = await auth.getSession();
  if (data?.user) redirect(returnTo);
  return <AuthForm mode="sign-in" returnTo={returnTo} locale={await getLocale()} />;
}
