import AuthForm from "../components/auth-form";
import AuthShell from "../components/auth-shell";

export default function RegisterPage() {
  return <AuthShell eyebrow="NOVO ACESSO" title="Crie sua conta" description="Comece a planejar cortes com mais precisão e menos desperdício."><AuthForm mode="register" /></AuthShell>;
}
