import AuthForm from "../components/auth-form";
import AuthShell from "../components/auth-shell";

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ retorno?: string; cadastro?: string }> }) {
  const { retorno, cadastro } = await searchParams;
  const initialMessage = cadastro === "sucesso" ? "Conta criada. Confira seu e-mail para ativá-la antes de entrar." : undefined;
  return <AuthShell eyebrow="ACESSO SEGURO" title="Entre na sua conta" description="Acesse seus projetos e continue de onde parou."><AuthForm mode="login" returnTo={retorno} initialMessage={initialMessage} /></AuthShell>;
}
