import AuthForm from "../components/auth-form";
import AuthShell from "../components/auth-shell";

export default function ForgotPasswordPage() {
  return <AuthShell eyebrow="RECUPERAR ACESSO" title="Esqueceu a senha?" description="Informe seu e-mail. Se houver uma conta cadastrada, enviaremos um link seguro."><AuthForm mode="forgot" /></AuthShell>;
}
