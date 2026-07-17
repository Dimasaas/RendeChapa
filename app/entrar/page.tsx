import AuthForm from "../components/auth-form";
import AuthShell from "../components/auth-shell";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ retorno?: string }> }) {
  const { retorno } = await searchParams;
  return <AuthShell eyebrow="ACESSO SEGURO" title="Entre na sua conta" description="Acesse seus projetos e continue de onde parou."><AuthForm mode="login" returnTo={retorno} /></AuthShell>;
}
