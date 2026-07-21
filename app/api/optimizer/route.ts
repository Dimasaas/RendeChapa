import { NextResponse } from "next/server";
import { getCurrentUser, hasActiveAccess } from "../../lib/auth";
import { optimize, type PieceRow, type CutStrategy } from "../../optimizer";

export const runtime = "nodejs";

type OptimizationRequest = {
  rows?: PieceRow[];
  boardWidth?: number;
  boardHeight?: number;
  kerf?: number;
  trim?: number;
  strategy?: CutStrategy;
};

const precise = (value: number) => Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;

function validRequest(body: OptimizationRequest) {
  const { rows, boardWidth, boardHeight, kerf, trim, strategy } = body;
  if (strategy !== undefined && strategy !== "economica" && strategy !== "equilibrada" && strategy !== "facil") return false;
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 200) return false;
  if (![boardWidth, boardHeight, kerf, trim].every((value) => typeof value === "number" && precise(value))) return false;
  if (!boardWidth || !boardHeight || boardWidth <= 0 || boardHeight <= 0 || boardWidth > 100_000 || boardHeight > 100_000) return false;
  if (kerf == null || trim == null || kerf < 0 || trim < 0 || kerf > 1_000 || trim * 2 >= Math.min(boardWidth, boardHeight)) return false;
  let totalPieces = 0;
  for (const row of rows) {
    totalPieces += row.qty;
    if (!Number.isInteger(row.id) || typeof row.name !== "string" || !row.name.trim() || row.name.length > 120) return false;
    if (!precise(row.width) || !precise(row.height) || row.width <= 0 || row.height <= 0 || row.width > 100_000 || row.height > 100_000) return false;
    if (!Number.isInteger(row.qty) || row.qty < 1 || row.qty > 500) return false;
    if (row.rotation !== "free" && row.rotation !== "locked") return false;
    if (typeof row.color !== "string" || !/^#[0-9a-f]{6}$/i.test(row.color)) return false;
  }
  return totalPieces <= 1_000;
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "Sessão expirada." }, { status: 401 });
  if (!hasActiveAccess(user)) return NextResponse.json({ error: "Seu período de acesso terminou." }, { status: 402 });
  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > 250_000) return NextResponse.json({ error: "Projeto acima do limite permitido." }, { status: 413 });
  try {
    const body = await request.json() as OptimizationRequest;
    if (!validRequest(body)) return NextResponse.json({ error: "Dados de corte inválidos ou acima dos limites de segurança." }, { status: 400 });
    const result = optimize(body.rows!, body.boardWidth!, body.boardHeight!, body.kerf!, body.trim!, body.strategy || "equilibrada");
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("optimizer_api_error", error);
    return NextResponse.json({ error: "Não foi possível calcular o plano agora." }, { status: 500 });
  }
}
