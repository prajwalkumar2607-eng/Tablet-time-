import Link from "next/link";

export function LegalFooter() {
  return <footer className="site-footer"><Link className="brand" href="/"><span className="brand-mark" aria-hidden="true">t</span><span>tablet<span className="brand-light">time</span></span></Link><span>Family care, kept in view.</span><nav aria-label="Legal"><Link href="/terms">Terms of Service</Link><Link href="/privacy">Privacy Policy</Link></nav></footer>;
}
