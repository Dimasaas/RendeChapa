"use client";

import Image from "next/image";
import { ComponentProps, useEffect, useRef, useState } from "react";
import { initMercadoPago, Payment } from "@mercadopago/sdk-react";

const publicKey = process.env.NEXT_PUBLIC_MERCADO_PAGO_PUBLIC_KEY;
if (publicKey) initMercadoPago(publicKey, { locale: "pt-BR", advancedFraudPrevention: true });

type ProcessResponse = {
  paymentId?: string | null;
  status?: string;
  statusDetail?: string | null;
  error?: string;
  pix?: { qrCode: string; qrCodeBase64?: string | null; ticketUrl?: string | null } | null;
};

export default function PaymentBrick({ payerEmail }: { payerEmail: string }) {
  const attemptId = useRef<string | null>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState("");
  const [pix, setPix] = useState<(NonNullable<ProcessResponse["pix"]> & { paymentId: string }) | null>(null);
  const [copied, setCopied] = useState(false);

  const initialization: ComponentProps<typeof Payment>["initialization"] = {
    amount: 49.9,
    payer: { email: payerEmail },
  };
  const customization: ComponentProps<typeof Payment>["customization"] = {
    paymentMethods: {
      creditCard: "all",
      debitCard: "all",
      bankTransfer: "all",
      maxInstallments: 1,
    },
    visual: {
      style: {
        theme: "default",
        customVariables: {
          baseColor: "#255d4d",
          baseColorFirstVariant: "#193f35",
          borderRadiusMedium: "5px",
          formBackgroundColor: "#ffffff",
          inputBackgroundColor: "#ffffff",
        },
      },
      defaultPaymentOption: { creditCardForm: true },
    },
  };
  const onSubmit: ComponentProps<typeof Payment>["onSubmit"] = async ({ formData }) => {
    setError("");
    const requestId = attemptId.current || crypto.randomUUID();
    attemptId.current = requestId;
    const response = await fetch("/api/billing/process", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Client-Request-Id": requestId },
      body: JSON.stringify(formData),
    });
    const data = await response.json() as ProcessResponse;
    if (!response.ok) {
      setError(data.error || "O pagamento não pôde ser processado.");
      throw new Error(data.error || "payment_failed");
    }
    if (data.status === "approved" && data.paymentId) {
      window.location.assign(`/pagamento?payment_id=${encodeURIComponent(data.paymentId)}&retorno=sucesso`);
      return;
    }
    if (data.pix?.qrCode && data.paymentId) {
      setPix({ ...data.pix, paymentId: data.paymentId });
      return;
    }
    if (["rejected", "cancelled"].includes(data.status || "")) {
      attemptId.current = null;
      setError("Pagamento recusado. Confira os dados ou escolha outra forma de pagamento.");
      throw new Error(data.statusDetail || "payment_rejected");
    }
    if (data.paymentId) window.location.assign(`/pagamento?payment_id=${encodeURIComponent(data.paymentId)}&retorno=pendente`);
  };

  async function copyPixCode() {
    if (!pix) return;
    await navigator.clipboard.writeText(pix.qrCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2500);
  }

  useEffect(() => {
    if (!pix) return;

    let stopped = false;
    const synchronize = async () => {
      try {
        const response = await fetch("/api/billing/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ paymentId: pix.paymentId }),
        });
        if (!response.ok || stopped) return;
        const data = await response.json() as ProcessResponse;
        if (data.status === "approved") {
          window.location.assign(`/pagamento?payment_id=${encodeURIComponent(pix.paymentId)}&retorno=sucesso`);
        }
      } catch {
        // A próxima consulta tenta novamente; o QR Code continua válido.
      }
    };

    void synchronize();
    const interval = window.setInterval(synchronize, 5000);
    return () => {
      stopped = true;
      window.clearInterval(interval);
    };
  }, [pix]);

  if (!publicKey) return <div className="form-alert error">O pagamento está temporariamente indisponível. A Public Key do Mercado Pago não foi configurada.</div>;

  if (pix) return <div className="pix-result">
    <span className="marketing-kicker">PIX GERADO</span>
    <h3>Escaneie para concluir</h3>
    <p>Após o pagamento, a confirmação do acesso acontece automaticamente.</p>
    {pix.qrCodeBase64 && <Image src={`data:image/png;base64,${pix.qrCodeBase64}`} alt="QR Code PIX do pagamento" width={220} height={220} unoptimized />}
    <button className="site-button full" type="button" onClick={copyPixCode}>{copied ? "Código copiado" : "Copiar código PIX"}</button>
    {pix.ticketUrl && <a className="site-link" href={pix.ticketUrl} target="_blank" rel="noreferrer">Abrir instruções do PIX</a>}
  </div>;

  return <div className="brick-shell">
    {!ready && <div className="brick-loading"><span className="status-orbit" />Carregando ambiente seguro...</div>}
    {error && <div className="form-alert error" role="alert">{error}</div>}
    <Payment
      initialization={initialization}
      customization={customization}
      locale="pt-BR"
      onSubmit={onSubmit}
      onReady={() => setReady(true)}
      onError={() => setError("Não foi possível carregar uma das opções de pagamento. Atualize a página e tente novamente.")}
    />
  </div>;
}
