"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

export default function VerifyAccount({ token }: { token?: string }) {
  const [state, setState] = useState<"loading" | "success" | "error">(token ? "loading" : "error");
  const [message, setMessage] = useState(token ? "Confirmando seu e-mail..." : "O link de confirmação está incompleto.");
  useEffect(() => {
    if (!token) return;
    fetch("/api/auth/verify-email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) })
      .then(async (response) => ({ ok: response.ok, data: await response.json() as { error?: string; message?: string } }))
      .then(({ ok, data }) => { setState(ok ? "success" : "error"); setMessage(data.message || data.error || "Não foi possível confirmar."); })
      .catch(() => { setState("error"); setMessage("Não foi possível confirmar agora."); });
  }, [token]);
  return <div className={`verify-state ${state}`}><span className="verify-icon">{state === "loading" ? "…" : state === "success" ? "✓" : "!"}</span><h1>{state === "success" ? "Conta ativada" : state === "error" ? "Link inválido" : "Só um instante"}</h1><p>{message}</p>{state !== "loading" && <Link className="site-button" href="/entrar">Ir para o login</Link>}</div>;
}
