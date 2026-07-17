import SiteHeader from "../components/site-header";
import VerifyAccount from "../components/verify-account";

export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <div className="marketing-shell"><SiteHeader compact /><main className="verify-page"><VerifyAccount token={token} /></main></div>;
}
