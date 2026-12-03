import { AuthForm } from "@/app/auth/AuthForm";
import { getLocale } from "@/lib/i18n";

export default async function SignInPage({searchParams}:{searchParams:Promise<{returnTo?:string}>}) {
  const p=await searchParams; const returnTo=p.returnTo?.startsWith("/")&&!p.returnTo.startsWith("//")?p.returnTo:"/";
  return <AuthForm mode="sign-in" returnTo={returnTo} locale={await getLocale()} />;
}
