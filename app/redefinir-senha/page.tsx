import AuthForm from "../components/auth-form";
import AuthShell from "../components/auth-shell";

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AuthShell eyebrow="NOVA SENHA" title="Defina sua nova senha" description="O link é válido por tempo limitado e só pode ser usado uma vez."><AuthForm mode="reset" token={token} /></AuthShell>;
}
