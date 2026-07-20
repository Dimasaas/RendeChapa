"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";

type Mode = "login" | "register" | "forgot" | "reset";

export default function AuthForm({ mode, token, returnTo, initialMessage }: { mode: Mode; token?: string; returnTo?: string; initialMessage?: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(initialMessage || "");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formElement = event.currentTarget;
    setLoading(true); setError(""); setSuccess("");
    const form = new FormData(formElement);
    const payload: Record<string, unknown> = Object.fromEntries(form.entries());
    if (mode === "register") payload.acceptTerms = form.get("acceptTerms") === "on";
    if (mode === "reset") payload.token = token;
    const endpoint = mode === "forgot" ? "forgot-password" : mode === "reset" ? "reset-password" : mode;
    try {
      const response = await fetch(`/api/auth/${endpoint}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json() as { error?: string; message?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível concluir.");
      if (mode === "login") {
        const safeReturnTo = returnTo?.startsWith("/") && !returnTo.startsWith("//") && !returnTo.includes("\\") ? returnTo : "/painel";
        window.location.href = safeReturnTo;
        return;
      }
      if (mode === "register") {
        window.location.href = "/entrar?cadastro=sucesso";
        return;
      }
      setSuccess(data.message || "Tudo certo.");
      formElement.reset();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível concluir.");
    } finally { setLoading(false); }
  }

  return <form className="auth-form" onSubmit={submit}>
    {mode === "register" && <label><span>Nome completo</span><input name="name" autoComplete="name" required minLength={2} placeholder="Como podemos chamar você?" /></label>}
    {mode !== "reset" && <label><span>E-mail</span><input name="email" type="email" autoComplete="email" required placeholder="voce@empresa.com.br" /></label>}
    {(mode === "login" || mode === "register" || mode === "reset") && <label><span>{mode === "reset" ? "Nova senha" : "Senha"}</span><input name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "login" ? 1 : 10} placeholder={mode === "login" ? "Sua senha" : "Mínimo de 10 caracteres"} /></label>}
    {mode === "register" && <label className="check-field"><input name="acceptTerms" type="checkbox" required /><span>Concordo com os termos de uso e a política de privacidade.</span></label>}
    {error && <div className="form-alert error" role="alert">{error}</div>}
    {success && <div className="form-alert success" role="status">{success}</div>}
    <button className="site-button full" disabled={loading}>{loading ? "Processando..." : mode === "login" ? "Entrar" : mode === "register" ? "Criar minha conta" : mode === "forgot" ? "Enviar instruções" : "Salvar nova senha"}</button>
    {mode === "login" && <div className="auth-links"><Link href="/recuperar-senha">Esqueci minha senha</Link><Link href="/criar-conta">Criar uma conta</Link></div>}
    {mode !== "login" && <div className="auth-links centered"><Link href="/entrar">Voltar para o login</Link></div>}
  </form>;
}
