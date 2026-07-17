"use client";

import { useState } from "react";

export default function LogoutButton() {
  const [loading, setLoading] = useState(false);
  return <button className="site-button ghost" disabled={loading} onClick={async () => {
    setLoading(true);
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/";
  }}>{loading ? "Saindo..." : "Sair da conta"}</button>;
}
