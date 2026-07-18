"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

type State = "checking" | "approved" | "pending" | "failed";

export default function PaymentStatus({ paymentId, returnStatus }: { paymentId?: string; returnStatus?: string }) {
  const [state, setState] = useState<State>(paymentId ? "checking" : returnStatus === "falha" ? "failed" : "pending");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [error, setError] = useState("");

  const verify = useCallback(async () => {
    if (!paymentId) return;
    setState("checking");
    setError("");
    try {
      const response = await fetch("/api/billing/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId }),
      });
      const data = await response.json() as { active?: boolean; status?: string; expiresAt?: string | null; error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível consultar o pagamento.");
      if (data.active && data.status === "approved") {
        setExpiresAt(data.expiresAt || null);
        setState("approved");
      } else if (["rejected", "cancelled", "refunded", "charged_back"].includes(data.status || "")) {
        setState("failed");
      } else {
        setState("pending");
      }
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Não foi possível consultar o pagamento.");
      setState("pending");
    }
  }, [paymentId]);

  useEffect(() => {
    if (!paymentId) return;
    let active = true;
    fetch("/api/billing/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentId }),
    }).then(async (response) => {
      const data = await response.json() as { active?: boolean; status?: string; expiresAt?: string | null; error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível consultar o pagamento.");
      return data;
    }).then((data) => {
      if (!active) return;
      if (data.active && data.status === "approved") {
        setExpiresAt(data.expiresAt || null);
        setState("approved");
      } else if (["rejected", "cancelled", "refunded", "charged_back"].includes(data.status || "")) {
        setState("failed");
      } else {
        setState("pending");
      }
    }).catch((requestError) => {
      if (!active) return;
      setError(requestError instanceof Error ? requestError.message : "Não foi possível consultar o pagamento.");
      setState("pending");
    });
    return () => { active = false; };
  }, [paymentId]);

  if (state === "checking") return <div className="payment-result checking"><span className="status-orbit" /><h1>Confirmando pagamento</h1><p>Estamos consultando o Mercado Pago e validando a liberação no servidor.</p></div>;
  if (state === "approved") return <div className="payment-result approved"><span className="result-icon">✓</span><span className="marketing-kicker">PAGAMENTO APROVADO</span><h1>Acesso liberado.</h1><p>Seus 30 dias estão ativos{expiresAt ? ` até ${new Intl.DateTimeFormat("pt-BR", { dateStyle: "long" }).format(new Date(expiresAt))}` : ""}.</p><Link className="site-button large" href="/ferramenta">Abrir o otimizador <span>→</span></Link></div>;
  if (state === "failed") return <div className="payment-result failed"><span className="result-icon">!</span><span className="marketing-kicker">PAGAMENTO NÃO CONCLUÍDO</span><h1>Nenhuma cobrança foi confirmada.</h1><p>Você pode tentar novamente com outra forma de pagamento. Sua conta continua disponível.</p><Link className="site-button large" href="/assinar">Tentar novamente</Link></div>;
  return <div className="payment-result pending"><span className="result-icon">…</span><span className="marketing-kicker">PAGAMENTO EM ANÁLISE</span><h1>Aguardando confirmação.</h1><p>Alguns meios de pagamento levam mais tempo. O acesso será liberado somente após a confirmação do Mercado Pago.</p>{error && <div className="form-alert error" role="alert">{error}</div>}{paymentId && <button className="site-button large" type="button" onClick={verify}>Verificar novamente</button>}<Link className="site-link" href="/painel">Voltar ao painel</Link></div>;
}
