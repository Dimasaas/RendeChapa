"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import TechnicalCanvas from "./technical-canvas";
import { optimize, type CutLine, type OptimizationResult, type PieceRow, type RotationMode } from "./optimizer";
import { getSessionUser, logout } from "./actions";

type ProjectSnapshot = {
  projectName: string;
  clientName: string;
  material: string;
  boardWidth: number;
  boardHeight: number;
  kerf: number;
  trim: number;
  utilizationTarget: number;
  sheetPrice: number;
  cutPrice: number;
  rows: PieceRow[];
};
type ResultContext = ProjectSnapshot & { signature: string; generatedAt: string };
type SavedProject = { id: string; updatedAt: string; data: ProjectSnapshot };
type AppView = "input" | "plan" | "analysis";

const STORAGE_KEY = "rendechapa-projetos-v1";
const LEGACY_STORAGE_KEYS = ["riscou-projetos-v1", "plano-corte-projetos-v1"];
const PALETTE = ["#efb45f", "#79b9a7", "#83a0d1", "#d28b80", "#a38dcb", "#a9ba70"];
const DEFAULT_PIECES: PieceRow[] = [
  { id: 1, name: "Peça 35 × 70", width: 35, height: 70, qty: 4, color: PALETTE[0], rotation: "free" },
  { id: 2, name: "Peça 70 × 65", width: 70, height: 65, qty: 7, color: PALETTE[1], rotation: "free" },
  { id: 3, name: "Peça 100 × 45", width: 100, height: 45, qty: 6, color: PALETTE[2], rotation: "free" },
];

const fmt = (value: number, digits = 1) => new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: digits,
}).format(value);
const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const normalizeHeader = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
const slug = (value: string) => value.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase() || "rendechapa";

function projectSignature(snapshot: ProjectSnapshot) {
  return JSON.stringify(snapshot);
}

function alphaLabel(value: number) {
  let cursor = Math.max(1, Math.floor(value));
  let label = "";
  while (cursor > 0) {
    cursor -= 1;
    label = String.fromCharCode(65 + (cursor % 26)) + label;
    cursor = Math.floor(cursor / 26);
  }
  return label;
}

const hasCentimeterPrecision = (value: number) => Number.isFinite(value) && Math.abs(value * 100 - Math.round(value * 100)) < 1e-7;
const normalizedPercent = (value: number) => Math.min(100, Math.max(1, value || 80));

function optimizeInWorker(rows: PieceRow[], boardWidth: number, boardHeight: number, kerf: number, trim: number) {
  if (typeof Worker === "undefined") return Promise.resolve(optimize(rows, boardWidth, boardHeight, kerf, trim));
  return new Promise<OptimizationResult>((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(new URL("./optimizer.worker.ts", import.meta.url), { type: "module" });
    } catch {
      window.setTimeout(() => resolve(optimize(rows, boardWidth, boardHeight, kerf, trim)), 0);
      return;
    }
    let settled = false;
    const finish = (result: OptimizationResult) => {
      if (settled) return;
      settled = true;
      worker.terminate();
      resolve(result);
    };
    worker.onmessage = (event: MessageEvent<OptimizationResult>) => finish(event.data);
    worker.onerror = () => window.setTimeout(() => finish(optimize(rows, boardWidth, boardHeight, kerf, trim)), 0);
    worker.postMessage({ rows, boardWidth, boardHeight, kerf, trim });
  });
}

function downloadText(filename: string, content: string) {
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function cutCoordinate(cut: CutLine) {
  return `${cut.axis === "vertical" ? "X" : "Y"} = ${fmt(cut.finishedAt, 2)} cm`;
}

function cutSpan(cut: CutLine) {
  return cut.axis === "vertical"
    ? `Y ${fmt(cut.y1, 2)} → ${fmt(cut.y2, 2)} cm`
    : `X ${fmt(cut.x1, 2)} → ${fmt(cut.x2, 2)} cm`;
}

function bladeCoordinate(cut: CutLine) {
  return `${cut.axis === "vertical" ? "X" : "Y"} = ${fmt(cut.bladeCenter, 3)} cm`;
}

function kerfDirection(cut: CutLine) {
  const axis = cut.axis === "vertical" ? "X" : "Y";
  return `${cut.kerfSide === "positive" ? "+" : "−"}${axis}`;
}
export default function Home() {
  const [projectName, setProjectName] = useState("Cozinha — orçamento inicial");
  const [userSession, setUserSession] = useState<{ name: string; email: string; type: string } | null>(null);

  useEffect(() => {
    async function check() {
      try {
        const res = await getSessionUser();
        if (res) {
          setUserSession({ name: res.user.name, email: res.user.email, type: res.type });
        }
      } catch {}
    }
    check();
  }, []);
  const [clientName, setClientName] = useState("");
  const [material, setMaterial] = useState("MDF 18 mm");
  const [boardWidth, setBoardWidth] = useState(275);
  const [boardHeight, setBoardHeight] = useState(185);
  const [kerf, setKerf] = useState(0.3);
  const [trim, setTrim] = useState(0);
  const [utilizationTarget, setUtilizationTarget] = useState(80);
  const [sheetPrice, setSheetPrice] = useState(240);
  const [cutPrice, setCutPrice] = useState(2.5);
  const [rows, setRows] = useState<PieceRow[]>(DEFAULT_PIECES);
  const [result, setResult] = useState<OptimizationResult | null>(null);
  const [resultContext, setResultContext] = useState<ResultContext | null>(null);
  const [activeView, setActiveView] = useState<AppView>("plan");
  const [activeSheetIndex, setActiveSheetIndex] = useState(0);
  const [selectedCutOrder, setSelectedCutOrder] = useState<number | null>(null);
  const [isOptimizing, setIsOptimizing] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const resultTitleRef = useRef<HTMLHeadingElement>(null);
  const optimizationRunRef = useRef(0);
  const currentSnapshot = useMemo<ProjectSnapshot>(() => ({
    projectName,
    clientName,
    material,
    boardWidth,
    boardHeight,
    kerf,
    trim,
    utilizationTarget,
    sheetPrice,
    cutPrice,
    rows,
  }), [projectName, clientName, material, boardWidth, boardHeight, kerf, trim, utilizationTarget, sheetPrice, cutPrice, rows]);
  const currentSignature = useMemo(
    () => projectSignature(currentSnapshot),
    [currentSnapshot],
  );
  const latestSignatureRef = useRef(currentSignature);

  useEffect(() => {
    latestSignatureRef.current = currentSignature;
  }, [currentSignature]);

  const makeSnapshot = (): ProjectSnapshot => currentSnapshot;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const current = localStorage.getItem(STORAGE_KEY);
        const legacy = LEGACY_STORAGE_KEYS.map((key) => localStorage.getItem(key)).find(Boolean);
        const projects = JSON.parse(current ?? legacy ?? "[]");
        setSavedProjects(projects);
        if (!current && legacy) localStorage.setItem(STORAGE_KEY, legacy);
      } catch { setSavedProjects([]); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const runId = ++optimizationRunRef.current;
    const initialSnapshot: ProjectSnapshot = {
      projectName: "Cozinha — orçamento inicial", clientName: "", material: "MDF 18 mm",
      boardWidth: 275, boardHeight: 185, kerf: 0.3, trim: 0, utilizationTarget: 80,
      sheetPrice: 240, cutPrice: 2.5, rows: DEFAULT_PIECES,
    };
    const signature = projectSignature(initialSnapshot);
    let active = true;
    optimizeInWorker(DEFAULT_PIECES, 275, 185, 0.3, 0).then((nextResult) => {
      if (!active || runId !== optimizationRunRef.current) return;
      if (nextResult.solver.valid) {
        setResult(nextResult);
        setResultContext({ ...initialSnapshot, signature, generatedAt: new Date().toISOString() });
        setSelectedCutOrder(null);
      } else {
        setError("Não foi possível validar o plano inicial.");
      }
      setIsOptimizing(false);
    });
    return () => { active = false; };
  }, []);

  const totalRequested = rows.reduce((sum, row) => sum + Math.max(0, Math.floor(row.qty || 0)), 0);
  const planTarget = normalizedPercent(resultContext?.utilizationTarget ?? utilizationTarget);
  const planStale = Boolean(result && resultContext && resultContext.signature !== currentSignature);
  const activeSheet = result?.sheets[activeSheetIndex] ?? null;
  const selectedCut = activeSheet?.cuts.find((cut) => cut.order === selectedCutOrder) ?? null;

  const analysis = useMemo(() => {
    if (!result || !resultContext) return null;
    const sheetArea = result.sheetArea;
    const sheetStats = result.sheets.map((sheet, index) => {
      const usedArea = sheet.placements.reduce((sum, piece) => sum + piece.placedWidth * piece.placedHeight, 0);
      return {
        index,
        usedArea,
        utilization: sheetArea > 0 ? usedArea / sheetArea * 100 : 0,
        usableOccupancy: result.usableSheetArea > 0 ? usedArea / result.usableSheetArea * 100 : 0,
      };
    });
    const largestOffcut = result.sheets.flatMap((sheet, sheetIndex) => sheet.free.map((rect) => ({ ...rect, sheetIndex, area: rect.w * rect.h }))).sort((a, b) => b.area - a.area)[0] ?? null;
    const rotatedCount = result.sheets.flatMap((sheet) => sheet.placements).filter((piece) => piece.rotated).length;
    const areaLowerBound = result.usableSheetArea > 0 ? Math.ceil(result.totalArea / result.usableSheetArea) : 0;
    const materialCost = result.sheets.length * Math.max(0, resultContext.sheetPrice);
    const cuttingCost = result.totalCutLength / 100 * Math.max(0, resultContext.cutPrice);
    return { sheetStats, largestOffcut, rotatedCount, areaLowerBound, materialCost, cuttingCost, estimatedCost: materialCost + cuttingCost };
  }, [result, resultContext]);

  const targetReached = Boolean(result && result.efficiency >= planTarget);
  const minimumAdditionalArea = result ? Math.max(0, result.sheetArea * result.sheets.length * planTarget / 100 - result.totalArea) : 0;

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  };

  const updateRow = (id: number, field: keyof PieceRow, value: string | number) => {
    setRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
  };

  const addRow = () => {
    const id = Math.max(0, ...rows.map((row) => row.id)) + 1;
    setRows((current) => [...current, {
      id,
      name: `Peça ${id}`,
      width: 40,
      height: 40,
      qty: 1,
      color: PALETTE[(id - 1) % PALETTE.length],
      rotation: "free",
    }]);
  };

  const saveProject = () => {
    const id = activeProjectId ?? `project-${Date.now()}`;
    const entry: SavedProject = { id, updatedAt: new Date().toISOString(), data: makeSnapshot() };
    const next = [entry, ...savedProjects.filter((project) => project.id !== id)].slice(0, 30);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    setSavedProjects(next);
    setActiveProjectId(id);
    flash("Projeto salvo neste dispositivo.");
  };

  const loadProject = async (id: string) => {
    const project = savedProjects.find((item) => item.id === id);
    if (!project) return;
    const data = project.data;
    const normalizedRows = data.rows.map((row, index) => ({
      ...row,
      rotation: row.rotation ?? "free",
      color: row.color ?? PALETTE[index % PALETTE.length],
    }));
    const loadedSnapshot: ProjectSnapshot = {
      projectName: data.projectName,
      clientName: data.clientName ?? "",
      material: data.material ?? "Material não informado",
      boardWidth: data.boardWidth,
      boardHeight: data.boardHeight,
      kerf: data.kerf,
      trim: data.trim ?? 0,
      utilizationTarget: data.utilizationTarget ?? 80,
      sheetPrice: data.sheetPrice ?? 0,
      cutPrice: data.cutPrice ?? 0,
      rows: normalizedRows,
    };
    setError("");
    setProjectName(loadedSnapshot.projectName);
    setClientName(loadedSnapshot.clientName);
    setMaterial(loadedSnapshot.material);
    setBoardWidth(loadedSnapshot.boardWidth);
    setBoardHeight(loadedSnapshot.boardHeight);
    setKerf(loadedSnapshot.kerf);
    setTrim(loadedSnapshot.trim);
    setUtilizationTarget(loadedSnapshot.utilizationTarget);
    setSheetPrice(loadedSnapshot.sheetPrice);
    setCutPrice(loadedSnapshot.cutPrice);
    setRows(normalizedRows);
    setActiveProjectId(id);
    setActiveView("input");
    const invalidLoadedRow = normalizedRows.findIndex((row) => !row.name.trim() || !Number.isFinite(row.width) || !Number.isFinite(row.height) || !hasCentimeterPrecision(row.width) || !hasCentimeterPrecision(row.height) || row.width <= 0 || row.height <= 0 || !Number.isInteger(row.qty) || row.qty <= 0);
    const loadedUsableWidth = loadedSnapshot.boardWidth - loadedSnapshot.trim * 2;
    const loadedUsableHeight = loadedSnapshot.boardHeight - loadedSnapshot.trim * 2;
    if (invalidLoadedRow >= 0 || ![loadedSnapshot.boardWidth, loadedSnapshot.boardHeight, loadedSnapshot.kerf, loadedSnapshot.trim].every(hasCentimeterPrecision) || loadedSnapshot.boardWidth <= 0 || loadedSnapshot.boardHeight <= 0 || loadedSnapshot.kerf < 0 || loadedSnapshot.trim < 0 || loadedUsableWidth <= 0 || loadedUsableHeight <= 0) {
      setError(invalidLoadedRow >= 0 ? `O projeto salvo tem dados inválidos na linha ${invalidLoadedRow + 1}; nenhuma peça foi omitida.` : "O projeto salvo tem medidas de chapa ou máquina inválidas.");
      setIsOptimizing(false);
      return;
    }
    setIsOptimizing(true);
    const runId = ++optimizationRunRef.current;
    const nextResult = await optimizeInWorker(normalizedRows, loadedSnapshot.boardWidth, loadedSnapshot.boardHeight, loadedSnapshot.kerf, loadedSnapshot.trim);
    if (runId !== optimizationRunRef.current) return;
    setIsOptimizing(false);
    if (!nextResult.solver.valid) {
      setError("O projeto salvo não gerou um plano válido. Confira medidas, refilo e rotação.");
      return;
    }
    const normalizedSnapshot = {
      ...loadedSnapshot,
      boardWidth: nextResult.board.width,
      boardHeight: nextResult.board.height,
      kerf: nextResult.board.kerf,
      trim: nextResult.board.trim,
    };
    const signature = projectSignature(normalizedSnapshot);
    setBoardWidth(normalizedSnapshot.boardWidth);
    setBoardHeight(normalizedSnapshot.boardHeight);
    setKerf(normalizedSnapshot.kerf);
    setTrim(normalizedSnapshot.trim);
    setResult(nextResult);
    setResultContext({ ...normalizedSnapshot, signature, generatedAt: new Date().toISOString() });
    setActiveSheetIndex(0);
    setSelectedCutOrder(null);
    setActiveView("plan");
    flash("Projeto carregado e recalculado.");
  };

  const calculate = async () => {
    setError("");
    const usableWidth = boardWidth - trim * 2;
    const usableHeight = boardHeight - trim * 2;
    if (boardWidth <= 0 || boardHeight <= 0 || kerf < 0 || trim < 0 || usableWidth <= 0 || usableHeight <= 0) {
      setError("Confira as medidas da chapa, o refilo e a espessura da serra.");
      return;
    }
    if (![boardWidth, boardHeight, kerf, trim].every(hasCentimeterPrecision)) {
      setError("Use no máximo duas casas decimais nas medidas da chapa, no refilo e na serra (precisão de 0,01 cm).");
      return;
    }
    if (!Number.isFinite(utilizationTarget) || utilizationTarget < 1 || utilizationTarget > 100 || !Number.isFinite(sheetPrice) || sheetPrice < 0 || !Number.isFinite(cutPrice) || cutPrice < 0) {
      setError("Confira a meta de aproveitamento e os valores de custo.");
      return;
    }
    const invalidInputIndex = rows.findIndex((row) => !row.name.trim() || !Number.isFinite(row.width) || !Number.isFinite(row.height) || !hasCentimeterPrecision(row.width) || !hasCentimeterPrecision(row.height) || row.width <= 0 || row.height <= 0 || !Number.isInteger(row.qty) || row.qty <= 0);
    if (invalidInputIndex >= 0) {
      setError(`Corrija a linha ${invalidInputIndex + 1}: nome, medidas positivas com até duas casas decimais e quantidade inteira maior que zero são obrigatórios.`);
      return;
    }
    if (!rows.length) {
      setError("Adicione pelo menos uma peça.");
      return;
    }
    const invalid = rows.find((row) => {
      const normal = row.width <= usableWidth && row.height <= usableHeight;
      const rotated = row.rotation === "free" && row.height <= usableWidth && row.width <= usableHeight;
      return !normal && !rotated;
    });
    if (invalid) {
      setError(`${invalid.name} não cabe na área útil da chapa.`);
      return;
    }
    const context = makeSnapshot();
    const requestSignature = projectSignature(context);
    setIsOptimizing(true);
    const runId = ++optimizationRunRef.current;
    const nextResult = await optimizeInWorker(rows, boardWidth, boardHeight, kerf, trim);
    if (runId !== optimizationRunRef.current || requestSignature !== latestSignatureRef.current) {
      if (runId === optimizationRunRef.current) {
        setIsOptimizing(false);
        setError("Os dados mudaram durante o cálculo. Execute novamente para gerar um plano coerente com as medidas atuais.");
      }
      return;
    }
    setIsOptimizing(false);
    if (!nextResult.solver.valid) {
      setError("Não foi possível gerar um plano geometricamente válido. Revise as medidas e tente novamente.");
      return;
    }
    setResult(nextResult);
    setResultContext({ ...context, signature: requestSignature, generatedAt: new Date().toISOString() });
    setActiveSheetIndex(0);
    setSelectedCutOrder(null);
    setActiveView("plan");
    window.setTimeout(() => resultTitleRef.current?.focus(), 40);
  };

  const exportParts = () => {
    const content = [
      "nome;comprimento_cm;largura_cm;quantidade;rotacao",
      ...rows.map((row) => `"${row.name.replace(/"/g, '""')}";${row.width};${row.height};${row.qty};${row.rotation === "free" ? "livre" : "fixa"}`),
    ].join("\n");
    downloadText(`${slug(projectName)}-pecas.csv`, content);
  };

  const exportProduction = () => {
    if (!result || !resultContext || planStale || isOptimizing) return;
    const lines = [
      "TIPO;CHAPA;CODIGO;PECA;ORIGEM_X_CM;ORIGEM_Y_CM;COMP_FINAL_CM;LARG_FINAL_CM;COMP_PEDIDO_CM;LARG_PEDIDO_CM;GIRADA;SITUACAO_CORTE",
    ];
    result.sheets.forEach((sheet, sheetIndex) => sheet.placements.forEach((piece) => lines.push([
      "PECA", sheetIndex + 1, piece.code, `"${piece.name.replace(/"/g, '""')}"`, piece.x, piece.y,
      piece.placedWidth, piece.placedHeight, piece.width, piece.height, piece.rotated ? "sim" : "nao",
      sheet.alreadyFreePieceCodes.includes(piece.code) ? "dispensa_novo_corte" : "liberada_na_sequencia",
    ].join(";"))));
    lines.push("");
    lines.push("TIPO;CHAPA;ORDEM;OPERACAO;EIXO;REGIAO;REGIAO_X_CM;REGIAO_Y_CM;REGIAO_COMP_CM;REGIAO_LARG_CM;DEPENDE_DO_CORTE;COTA_ACABADA_GLOBAL_CM;TRECHO_INICIO_CM;TRECHO_FIM_CM;CENTRO_LAMINA_GLOBAL_CM;REFERENCIA_LOCAL;COTA_ACABADA_LOCAL_CM;REGULAGEM_CENTRO_LAMINA_LOCAL_CM;LADO_PERDA;ESPESSURA_SERRA_CM;PECAS_LIBERADAS");
    result.sheets.forEach((sheet, sheetIndex) => sheet.cuts.forEach((cut) => lines.push([
      "CORTE", sheetIndex + 1, cut.order, cut.kind === "trim" ? "refilo" : `retirada_corte_${cut.stage === 1 ? "primario" : "secundario"}`,
      cut.axis === "vertical" ? "vertical" : "horizontal", cut.regionId,
      cut.parentRect.x, cut.parentRect.y, cut.parentRect.w, cut.parentRect.h, cut.dependsOn ?? "",
      cut.finishedAt,
      cut.axis === "vertical" ? cut.y1 : cut.x1, cut.axis === "vertical" ? cut.y2 : cut.x2,
      cut.bladeCenter, cut.referenceEdge === "left" ? "borda_esquerda" : "borda_superior",
      cut.localFinishedOffset, cut.localBladeOffset, kerfDirection(cut), cut.kerf, cut.releasedPieceCodes.join(","),
    ].join(";"))));
    downloadText(`${slug(resultContext.projectName)}-producao-exata.csv`, lines.join("\n"));
  };

  const downloadProject = async () => {
    if (!result || !resultContext || planStale || isOptimizing || isDownloading) return;
    setIsDownloading(true);
    try {
    const paginateByActiveSheet = result.sheets.length > 6;
    const exportStartIndex = paginateByActiveSheet ? activeSheetIndex : 0;
    const exportSheets = paginateByActiveSheet ? [result.sheets[activeSheetIndex]] : result.sheets;
    const outputWidth = 1800;
    const horizontalRoom = 1500;
    const maximumTotalHeight = 12000;
    const fixedPerSheet = 190;
    const headerHeight = 150;
    const maximumBoardHeight = Math.max(120, (maximumTotalHeight - headerHeight - exportSheets.length * fixedPerSheet) / exportSheets.length);
    const scale = Math.min(horizontalRoom / resultContext.boardWidth, 1200 / resultContext.boardHeight, maximumBoardHeight / resultContext.boardHeight);
    const drawWidth = resultContext.boardWidth * scale;
    const drawHeight = resultContext.boardHeight * scale;
    const blockHeight = fixedPerSheet + drawHeight;
    const outputHeight = Math.ceil(headerHeight + blockHeight * exportSheets.length + 70);
    const canvas = document.createElement("canvas");
    canvas.width = outputWidth;
    canvas.height = outputHeight;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("O navegador não conseguiu criar a prancha.");

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, outputWidth, outputHeight);
    context.fillStyle = "#17241f";
    context.font = "700 38px Arial, sans-serif";
    context.fillText(resultContext.projectName, 78, 64);
    context.fillStyle = "#58635d";
    context.font = "500 20px Arial, sans-serif";
    context.fillText(`${resultContext.clientName || "Sem cliente"}  ·  ${resultContext.material}  ·  ${result.totalPieces} peças  ·  ${result.sheets.length} chapas`, 78, 101);
    context.textAlign = "right";
    context.fillText(`Plano gerado em ${new Date(resultContext.generatedAt).toLocaleString("pt-BR")}`, outputWidth - 78, 64);
    context.fillText(`Origem (0,0): canto superior esquerdo · medidas em cm`, outputWidth - 78, 101);
    context.textAlign = "left";
    context.strokeStyle = "#d9dedb";
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(78, 126);
    context.lineTo(outputWidth - 78, 126);
    context.stroke();

    exportSheets.forEach((sheet, localSheetIndex) => {
      const sheetIndex = exportStartIndex + localSheetIndex;
      const blockTop = headerHeight + localSheetIndex * blockHeight;
      const boardX = (outputWidth - drawWidth) / 2;
      const boardY = blockTop + 84;
      const usedArea = sheet.placements.reduce((sum, piece) => sum + piece.width * piece.height, 0);
      const utilization = usedArea / (resultContext.boardWidth * resultContext.boardHeight) * 100;

      context.fillStyle = "#17241f";
      context.font = "700 25px Arial, sans-serif";
      context.fillText(`CHAPA ${String(sheetIndex + 1).padStart(2, "0")}`, boardX, blockTop + 31);
      context.fillStyle = "#68736d";
      context.font = "500 18px Arial, sans-serif";
      context.fillText(`${fmt(resultContext.boardWidth, 2)} × ${fmt(resultContext.boardHeight, 2)} cm  ·  ${fmt(utilization)}% aproveitamento  ·  ${sheet.placements.length} peças  ·  ${sheet.cutCount} cortes`, boardX, blockTop + 60);

      context.fillStyle = "#fafafa";
      context.fillRect(boardX, boardY, drawWidth, drawHeight);

      sheet.free.forEach((rect) => {
        context.save();
        context.fillStyle = "#f2eee5";
        context.fillRect(boardX + rect.x * scale, boardY + rect.y * scale, rect.w * scale, rect.h * scale);
        context.strokeStyle = "rgba(57, 67, 62, .14)";
        context.lineWidth = 1;
        context.setLineDash([8, 8]);
        context.strokeRect(boardX + rect.x * scale, boardY + rect.y * scale, rect.w * scale, rect.h * scale);
        context.restore();
      });

      sheet.placements.forEach((piece) => {
        const x = boardX + piece.x * scale;
        const y = boardY + piece.y * scale;
        const width = piece.placedWidth * scale;
        const height = piece.placedHeight * scale;
        context.save();
        context.globalAlpha = .13;
        context.fillStyle = piece.color;
        context.fillRect(x, y, width, height);
        context.restore();
        context.save();
        context.strokeStyle = "#171d1a";
        context.lineWidth = 2;
        context.setLineDash([12, 8]);
        context.strokeRect(x, y, width, height);
        context.restore();

        const rotateLabel = width < 125 && height > width * 1.35;
        context.save();
        context.translate(x + width / 2, y + height / 2);
        if (rotateLabel) context.rotate(-Math.PI / 2);
        const available = rotateLabel ? height : width;
        const availableHeight = rotateLabel ? width : height;
        const fontSize = Math.max(12, Math.min(28, available / 9, availableHeight / 4));
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = "#111714";
        context.font = `700 ${fontSize}px Arial, sans-serif`;
        const cleanName = piece.name.length > 28 ? `${piece.name.slice(0, 25)}…` : piece.name;
        context.fillText(`${piece.code} · ${cleanName}${piece.rotated ? " ↻" : ""}`, 0, -fontSize * .62, Math.max(20, available - 14));
        context.font = `500 ${Math.max(11, fontSize * .78)}px Arial, sans-serif`;
        context.fillText(`${fmt(piece.placedWidth, 2)} × ${fmt(piece.placedHeight, 2)} cm`, 0, fontSize * .65, Math.max(20, available - 14));
        context.restore();
      });

      sheet.cuts.forEach((cut) => {
        const x1 = boardX + cut.x1 * scale;
        const y1 = boardY + cut.y1 * scale;
        const x2 = boardX + cut.x2 * scale;
        const y2 = boardY + cut.y2 * scale;
        const band = cut.kerfBand;
        if (band.w > 0 && band.h > 0) {
          context.fillStyle = cut.kind === "trim" ? "rgba(195, 50, 44, .22)" : "rgba(190, 87, 55, .20)";
          context.fillRect(boardX + band.x * scale, boardY + band.y * scale, band.w * scale, band.h * scale);
        }
        context.save();
        context.strokeStyle = cut.kind === "trim" ? "#b2463d" : "rgba(21, 27, 24, .48)";
        context.lineWidth = cut.kind === "trim" ? 2.5 : 1.5;
        context.setLineDash(cut.kind === "trim" ? [5, 4] : [10, 7]);
        context.beginPath();
        context.moveTo(x1, y1);
        context.lineTo(x2, y2);
        context.stroke();
        context.restore();
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        context.beginPath();
        context.arc(midX, midY, 12, 0, Math.PI * 2);
        context.fillStyle = cut.kind === "trim" ? "#b33b32" : "#263b32";
        context.fill();
        context.fillStyle = "#ffffff";
        context.font = "700 13px Arial, sans-serif";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillText(String(cut.order), midX, midY + .5);
      });

      context.strokeStyle = "#c3322c";
      context.lineWidth = 4;
      context.strokeRect(boardX, boardY, drawWidth, drawHeight);

      context.strokeStyle = "#303934";
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(boardX, boardY - 28);
      context.lineTo(boardX + drawWidth, boardY - 28);
      context.moveTo(boardX, boardY - 38);
      context.lineTo(boardX, boardY - 18);
      context.moveTo(boardX + drawWidth, boardY - 38);
      context.lineTo(boardX + drawWidth, boardY - 18);
      context.stroke();
      context.fillStyle = "#17241f";
      context.font = "600 17px Arial, sans-serif";
      context.textAlign = "center";
      context.textBaseline = "bottom";
      context.fillText(`${fmt(resultContext.boardWidth, 2)} cm`, boardX + drawWidth / 2, boardY - 34);
      context.save();
      context.translate(boardX - 36, boardY + drawHeight / 2);
      context.rotate(-Math.PI / 2);
      context.fillText(`${fmt(resultContext.boardHeight, 2)} cm`, 0, 0);
      context.restore();
      context.textAlign = "left";
      context.textBaseline = "alphabetic";
      context.fillStyle = "#68736d";
      context.font = "500 15px Arial, sans-serif";
      context.fillText(`Serra ${fmt(resultContext.kerf, 2)} cm · refilo ${fmt(resultContext.trim, 2)} cm/lado · ↻ indica peça girada no plano técnico`, boardX, boardY + drawHeight + 39);
    });

    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("A geração do arquivo PNG falhou.");
    downloadBlob(`${slug(resultContext.projectName)}-projeto${paginateByActiveSheet ? `-chapa-${String(activeSheetIndex + 1).padStart(2, "0")}` : ""}.png`, blob);
    flash(paginateByActiveSheet ? "Projeto grande: a chapa ativa foi baixada. Selecione as demais para baixar uma por vez." : "Prancha técnica baixada em alta resolução.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível gerar a prancha técnica.");
    } finally {
      setIsDownloading(false);
    }
  };

  const importCsv = async (file: File) => {
    try {
      const text = await file.text();
      const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);
      if (lines.length < 2) throw new Error("Arquivo sem peças.");
      const delimiter = lines[0].includes(";") ? ";" : ",";
      const headers = lines[0].split(delimiter).map(normalizeHeader);
      const indexOf = (...names: string[]) => headers.findIndex((header) => names.includes(header));
      const nameIndex = indexOf("nome", "peca", "label");
      const widthIndex = indexOf("comprimento", "comprimentocm", "width");
      const heightIndex = indexOf("largura", "larguracm", "height");
      const qtyIndex = indexOf("quantidade", "qtd", "qty");
      const rotationIndex = indexOf("rotacao", "rotation");
      if ([nameIndex, widthIndex, heightIndex, qtyIndex].some((index) => index < 0)) {
        throw new Error("Use as colunas nome, comprimento_cm, largura_cm e quantidade.");
      }
      const imported = lines.slice(1).map((line, index) => {
        const cells = line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));
        const rotationValue = rotationIndex >= 0 ? normalizeHeader(cells[rotationIndex] ?? "") : "livre";
        return {
          id: index + 1,
          name: cells[nameIndex] || `Peça ${index + 1}`,
          width: Number((cells[widthIndex] ?? "0").replace(",", ".")),
          height: Number((cells[heightIndex] ?? "0").replace(",", ".")),
          qty: Number(cells[qtyIndex] ?? 0),
          rotation: (["fixa", "fixed", "locked", "bloqueada"].includes(rotationValue) ? "locked" : "free") as RotationMode,
          color: PALETTE[index % PALETTE.length],
        };
      });
      const invalidIndex = imported.findIndex((row) => !Number.isFinite(row.width) || !Number.isFinite(row.height) || !hasCentimeterPrecision(row.width) || !hasCentimeterPrecision(row.height) || row.width <= 0 || row.height <= 0 || !Number.isInteger(row.qty) || row.qty <= 0);
      if (invalidIndex >= 0) throw new Error(`A linha ${invalidIndex + 2} do CSV tem medida ou quantidade inválida. Nenhuma linha foi omitida.`);
      if (!imported.length) throw new Error("Nenhuma peça foi encontrada.");
      setRows(imported);
      flash(`${imported.length} tipos de peça importados.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível importar o CSV.");
    }
  };

  const chooseSheet = (index: number) => {
    setActiveSheetIndex(index);
    setSelectedCutOrder(null);
  };

  const moveCut = (direction: -1 | 1) => {
    if (!activeSheet?.cuts.length) return;
    const currentIndex = activeSheet.cuts.findIndex((cut) => cut.order === selectedCutOrder);
    const nextIndex = currentIndex < 0 ? (direction > 0 ? 0 : activeSheet.cuts.length - 1) : Math.min(activeSheet.cuts.length - 1, Math.max(0, currentIndex + direction));
    setSelectedCutOrder(activeSheet.cuts[nextIndex].order);
  };

  const highlightCutFromTable = (order: number) => {
    setSelectedCutOrder(order);
    window.setTimeout(() => document.getElementById("technical-drawing")?.scrollIntoView({ behavior: "smooth", block: "start" }), 30);
  };

  const planWidth = resultContext?.boardWidth ?? boardWidth;
  const planHeight = resultContext?.boardHeight ?? boardHeight;

  return (
    <main className="app-shell">
      {notice && <div className="toast" role="status">{notice}</div>}
      <header className="app-header">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true"><span>R</span></div>
          <div><h1>RendeChapa</h1><p>Precisão para produção</p></div>
        </div>
        <nav className="app-tabs" aria-label="Etapas do projeto">
          <button aria-current={activeView === "input" ? "page" : undefined} className={activeView === "input" ? "active" : ""} onClick={() => setActiveView("input")}><span>01</span> Entrada</button>
          <button aria-current={activeView === "plan" ? "page" : undefined} className={activeView === "plan" ? "active" : ""} onClick={() => setActiveView("plan")}><span>02</span> Plano</button>
          <button aria-current={activeView === "analysis" ? "page" : undefined} className={activeView === "analysis" ? "active" : ""} onClick={() => setActiveView("analysis")} disabled={!result}><span>03</span> Análise</button>
        </nav>
        <div className="local-status">
          {userSession ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
              <span>Olá, <b>{userSession.name}</b> ({userSession.type === 'admin' ? 'Admin' : 'Usuário'})</span>
              {userSession.type === 'admin' && (
                <a href="/admin" style={{ color: 'var(--forest)', fontWeight: 'bold', textDecoration: 'none' }}>Painel</a>
              )}
              <button onClick={async () => { await logout(); window.location.reload(); }} style={{ background: 'none', border: 0, color: 'var(--danger)', fontWeight: 'bold', cursor: 'pointer', padding: 0 }}>Sair</button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
              <a href="/login" style={{ color: 'var(--forest)', fontWeight: 'bold', textDecoration: 'none' }}>Login</a>
              <a href="/register" style={{ color: 'var(--forest)', fontWeight: 'bold', textDecoration: 'none' }}>Registrar</a>
            </div>
          )}
        </div>
      </header>

      <section className="project-bar" aria-label="Identificação do projeto">
        <label className="project-name-field"><span>Projeto</span><input value={projectName} onChange={(event) => setProjectName(event.target.value)} /></label>
        <label><span>Cliente</span><input placeholder="Nome do cliente" value={clientName} onChange={(event) => setClientName(event.target.value)} /></label>
        <div className="project-actions">
          <button className="button secondary" type="button" onClick={saveProject}>Salvar</button>
          <select aria-label="Abrir projeto salvo" value={activeProjectId ?? ""} onChange={(event) => loadProject(event.target.value)}>
            <option value="">Abrir salvo…</option>
            {savedProjects.map((project) => <option key={project.id} value={project.id}>{project.data.projectName}</option>)}
          </select>
        </div>
      </section>

      {isOptimizing && (
        <div className="working-bar" role="status" aria-live="polite">
          <i /><span><b>Otimizando plano</b> — testando rotações, cantos e sequências guilhotinadas</span>
        </div>
      )}
      {error && activeView !== "input" && <div className="global-error" role="alert"><b>Não foi possível continuar:</b><span>{error}</span><button className="button secondary" onClick={() => setActiveView("input")}>Revisar entrada</button></div>}

      {activeView === "input" && (
        <section className="screen input-screen" aria-labelledby="input-title">
          <div className="screen-heading">
            <div><span className="kicker">ENTRADA DE PRODUÇÃO</span><h2 id="input-title">Defina chapa, máquina e peças</h2><p>As medidas desta tela formam a fonte do próximo cálculo.</p></div>
            <button className="button primary large" type="button" onClick={calculate} disabled={isOptimizing}>{isOptimizing ? "Calculando…" : "Gerar plano técnico"}<b aria-hidden="true">→</b></button>
          </div>

          {planStale && <div className="stale-banner"><b>O plano salvo está desatualizado.</b><span>Você alterou dados do projeto. O desenho anterior continua fiel ao snapshot antigo, mas exportação e impressão ficam bloqueadas até recalcular.</span></div>}
          {error && <div className="error-message" role="alert"><b>Não foi possível continuar</b><span>{error}</span></div>}

          <div className="input-grid">
            <section className="form-card" aria-labelledby="stock-title">
              <div className="card-heading"><span className="card-number">01</span><div><h3 id="stock-title">Chapa e máquina</h3><p>Medidas em centímetros</p></div></div>
              <label className="field full"><span>Material / espessura</span><input value={material} onChange={(event) => setMaterial(event.target.value)} /></label>
              <div className="field-row">
                <label className="field"><span>Comprimento da chapa</span><div className="unit-input"><input type="number" min="1" step="0.1" value={boardWidth} onChange={(event) => setBoardWidth(Number(event.target.value))} /><em>cm</em></div></label>
                <label className="field"><span>Largura da chapa</span><div className="unit-input"><input type="number" min="1" step="0.1" value={boardHeight} onChange={(event) => setBoardHeight(Number(event.target.value))} /><em>cm</em></div></label>
              </div>
              <div className="field-row">
                <label className="field"><span>Espessura da serra</span><div className="unit-input"><input type="number" min="0" step="0.01" value={kerf} onChange={(event) => setKerf(Number(event.target.value))} /><em>cm</em></div><small>Ex.: 0,3 cm = 3 mm</small></label>
                <label className="field"><span>Refilo por borda</span><div className="unit-input"><input type="number" min="0" step="0.1" value={trim} onChange={(event) => setTrim(Number(event.target.value))} /><em>cm</em></div><small>Aplicado nos quatro lados</small></label>
              </div>
            </section>

            <section className="form-card" aria-labelledby="budget-title">
              <div className="card-heading"><span className="card-number">02</span><div><h3 id="budget-title">Meta e orçamento</h3><p>Parâmetros comerciais</p></div></div>
              <label className="field full"><span>Meta de aproveitamento</span><div className="unit-input"><input type="number" min="1" max="100" step="1" value={utilizationTarget} onChange={(event) => setUtilizationTarget(Number(event.target.value))} /><em>%</em></div></label>
              <div className="field-row">
                <label className="field"><span>Preço da chapa</span><div className="unit-input"><em>R$</em><input type="number" min="0" step="1" value={sheetPrice} onChange={(event) => setSheetPrice(Number(event.target.value))} /></div></label>
                <label className="field"><span>Corte por metro</span><div className="unit-input"><em>R$</em><input type="number" min="0" step="0.1" value={cutPrice} onChange={(event) => setCutPrice(Number(event.target.value))} /></div></label>
              </div>
              <div className="machine-note"><b>Coordenadas de fábrica</b><p>Origem no canto superior esquerdo. O plano considera a perda real da lâmina e indica de que lado ela deve ficar.</p></div>
            </section>
          </div>

          <section className="parts-card" aria-labelledby="parts-title">
            <div className="parts-card-head">
              <div><span className="kicker">LISTA DE CORTE</span><h3 id="parts-title">Peças solicitadas <small>{totalRequested} unidades</small></h3></div>
              <div className="parts-actions">
                <input ref={fileInputRef} className="hidden-input" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) importCsv(file); event.target.value = ""; }} />
                <button className="text-button" type="button" onClick={() => fileInputRef.current?.click()}>Importar CSV</button>
                <button className="text-button" type="button" onClick={exportParts}>Baixar modelo</button>
                <button className="button secondary" type="button" onClick={addRow}>+ Adicionar peça</button>
              </div>
            </div>
            <div className="parts-table" aria-label="Lista de peças">
              <div className="parts-table-head"><span>Cód.</span><span>Identificação</span><span>Comprimento</span><span>Largura</span><span>Qtd.</span><span>Rotação / veio</span><span /></div>
              {rows.map((row, index) => (
                <div className="part-row" key={row.id}>
                  <span className="part-code" style={{ backgroundColor: row.color }}>{alphaLabel(index + 1)}</span>
                  <input aria-label={`Nome da peça ${index + 1}`} value={row.name} onChange={(event) => updateRow(row.id, "name", event.target.value)} />
                  <label><span>Comprimento</span><div className="compact-unit"><input aria-label={`Comprimento de ${row.name}`} type="number" min="0.1" step="0.1" value={row.width} onChange={(event) => updateRow(row.id, "width", Number(event.target.value))} /><em>cm</em></div></label>
                  <label><span>Largura</span><div className="compact-unit"><input aria-label={`Largura de ${row.name}`} type="number" min="0.1" step="0.1" value={row.height} onChange={(event) => updateRow(row.id, "height", Number(event.target.value))} /><em>cm</em></div></label>
                  <label><span>Quantidade</span><input aria-label={`Quantidade de ${row.name}`} type="number" min="1" step="1" value={row.qty} onChange={(event) => updateRow(row.id, "qty", Number(event.target.value))} /></label>
                  <label><span>Rotação / veio</span><select aria-label={`Rotação de ${row.name}`} value={row.rotation} onChange={(event) => updateRow(row.id, "rotation", event.target.value)}><option value="free">Livre — pode girar</option><option value="locked">Fixa — respeitar veio</option></select></label>
                  <button className="remove-button" type="button" aria-label={`Remover ${row.name}`} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>×</button>
                </div>
              ))}
            </div>
            <div className="parts-footer"><p>O motor preenche a chapa atual antes de abrir a próxima e só gira peças marcadas como livres.</p><button className="button primary" type="button" onClick={calculate} disabled={isOptimizing}>{isOptimizing ? "Calculando…" : "Otimizar e gerar plano"}<b aria-hidden="true">→</b></button></div>
          </section>
        </section>
      )}

      {activeView === "plan" && (
        <section className="screen plan-screen" aria-labelledby="plan-title" aria-busy={isOptimizing}>
          {!result || !resultContext || !analysis ? (
            <div className="empty-state"><i /><h2>{isOptimizing ? "Gerando plano técnico" : "Plano indisponível"}</h2><p>{isOptimizing ? "Avaliando geometrias válidas sem bloquear a tela." : "Volte à entrada, confira as medidas e execute o cálculo."}</p>{!isOptimizing && <button className="button primary" onClick={() => setActiveView("input")}>Revisar entrada</button>}</div>
          ) : (
            <>
              <div className="screen-heading plan-heading">
                <div><span className="kicker">PLANO DE PRODUÇÃO</span><h2 id="plan-title" ref={resultTitleRef} tabIndex={-1}>{resultContext.projectName}</h2><p>{result.solver.optimalSheetCount ? `${result.sheets.length} chapas — quantidade mínima comprovada` : `${result.sheets.length} chapas — melhor solução encontrada`}</p></div>
                <div className="heading-actions"><button className="button secondary" type="button" onClick={() => setActiveView("input")}>Editar entrada</button><button className="button secondary" type="button" onClick={exportProduction} disabled={planStale || isOptimizing}>CSV técnico</button><button className="button download" type="button" onClick={downloadProject} disabled={planStale || isOptimizing || isDownloading}>{isDownloading ? "GERANDO ARQUIVO…" : "BAIXAR PROJETO"}</button><button className="button dark" type="button" onClick={() => window.print()} disabled={planStale || isOptimizing}>Imprimir chapa ativa</button></div>
              </div>

              {planStale && <div className="stale-banner danger"><b>Este plano não corresponde mais à entrada atual.</b><span>O desenho e os documentos abaixo continuam ligados ao snapshot do último cálculo: {resultContext.projectName}, {resultContext.material}, chapa {fmt(resultContext.boardWidth)} × {fmt(resultContext.boardHeight)} cm, serra {fmt(resultContext.kerf, 2)} cm e refilo {fmt(resultContext.trim, 2)} cm. Recalcule antes de produzir.</span><button className="button primary" onClick={() => setActiveView("input")}>Revisar e recalcular</button></div>}

              <div className="summary-strip">
                <article className="summary-emphasis"><span>Chapas</span><strong>{result.sheets.length}</strong><small>{fmt(resultContext.boardWidth)} × {fmt(resultContext.boardHeight)} cm</small></article>
                <article><span>Peças posicionadas</span><strong>{result.totalPieces}</strong><small>{result.totalPieces}/{result.totalPieces} posicionadas e validadas</small></article>
                <article><span>Aproveitamento bruto</span><strong>{fmt(result.efficiency)}%</strong><div className="metric-progress" role="progressbar" aria-label="Aproveitamento" aria-valuenow={Math.round(result.efficiency)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${Math.min(100, result.efficiency)}%` }} /></div><small>meta do cálculo {fmt(planTarget)}%</small></article>
                <article><span>Operações</span><strong>{result.totalCutCount}</strong><small>{fmt(result.totalCutLength / 100, 2)} m lineares</small></article>
                <article><span>Custo estimado</span><strong>{money(analysis.estimatedCost)}</strong><small>{money(analysis.materialCost)} material + {money(analysis.cuttingCost)} corte</small></article>
              </div>

              <div className="sheet-selector" aria-label="Selecionar chapa">
                {result.sheets.map((sheet, index) => {
                  const stats = analysis.sheetStats[index];
                  return <button aria-pressed={activeSheetIndex === index} className={activeSheetIndex === index ? "active" : ""} key={index} onClick={() => chooseSheet(index)}><span>Chapa {String(index + 1).padStart(2, "0")}</span><b>{fmt(stats.utilization)}%</b><small>{sheet.placements.length} peças · {sheet.cutCount} cortes</small></button>;
                })}
              </div>

              {activeSheet && (
                <>
                  <div className="plan-workspace">
                    <article className="drawing-card print-area" id="technical-drawing">
                      <div className="drawing-head">
                        <div><span className="kicker">DESENHO TÉCNICO · CHAPA {String(activeSheetIndex + 1).padStart(2, "0")}</span><h3>{resultContext.material} · {fmt(planWidth)} × {fmt(planHeight)} cm</h3></div>
                        <div className="drawing-legend"><span><i className="legend-piece" /> Peças</span><span><i className="legend-kerf" /> Perda da serra</span><span><i className="legend-offcut" /> Sobra</span></div>
                      </div>
                      <div className="coordinate-notice"><b>Referência física</b><span>Origem <strong>(0,0)</strong> no canto superior esquerdo da chapa. X cresce para a direita; Y cresce para baixo. O desenho é proporcional — para riscar a chapa, use as cotas das tabelas, nunca pixels da tela.</span></div>
                      <div className="cut-controller" aria-live="polite">
                        <button type="button" onClick={() => moveCut(-1)} disabled={!selectedCut || selectedCut.order === activeSheet.cuts[0]?.order}>← Anterior</button>
                        <div>{selectedCut ? <><span>Corte <b>#{selectedCut.order}</b> de {activeSheet.cuts.length} · {selectedCut.kind === "trim" ? "Refilo" : `Retirada · corte ${selectedCut.stage === 1 ? "primário" : "secundário"}`}</span><strong>{cutCoordinate(selectedCut)} · centro da lâmina {bladeCoordinate(selectedCut)}</strong><small>Região {selectedCut.regionId} · regulagem local {fmt(selectedCut.localBladeOffset, 3)} cm desde a borda {selectedCut.referenceEdge === "left" ? "esquerda" : "superior"} · perda para {kerfDirection(selectedCut)}</small></> : <><span>Visão geral</span><strong>{activeSheet.cuts.length} operações numeradas</strong><small>Use Próximo ou selecione uma linha na tabela para destacar o corte.</small></>}</div>
                        <button type="button" onClick={() => moveCut(1)} disabled={Boolean(selectedCut && selectedCut.order === activeSheet.cuts.at(-1)?.order)}>Próximo →</button>
                        {selectedCut && <button className="clear-cut" type="button" onClick={() => setSelectedCutOrder(null)}>Ver todos</button>}
                      </div>
                      <TechnicalCanvas sheet={activeSheet} boardWidth={planWidth} boardHeight={planHeight} selectedCutOrder={selectedCutOrder} />
                      <div className="drawing-foot"><span>Escala automática para visualização</span><span>Precisão numérica: 0,01 cm</span><span>Serra: {fmt(resultContext.kerf, 2)} cm</span><span>Refilo: {fmt(resultContext.trim, 2)} cm/lado</span></div>
                    </article>

                    <aside className="rationale-card">
                      <span className="kicker">POR QUE ESTE PLANO VENCEU</span>
                      <h3>Decisão em ordem de prioridade</h3>
                      <ol>
                        <li><span>1</span><div><b>Menor número de chapas</b><p>{result.solver.optimalSheetCount ? `${result.sheets.length} é o mínimo comprovado pelo limite geométrico.` : `${result.sheets.length} foi o menor total encontrado pela busca.`}</p></div></li>
                        <li><span>2</span><div><b>Esgotar encaixes na chapa atual</b><p>A busca só abriu a seguinte quando nenhuma peça restante cabia nas sobras retangulares do estado atual. A chapa 1 terminou com {fmt(analysis.sheetStats[0]?.utilization ?? 0)}%.</p></div></li>
                        <li><span>3</span><div><b>Reduzir operações</b><p>{result.totalCutCount} cortes, incluindo {resultContext.trim > 0 ? "os refilos" : "apenas cortes de produção"}.</p></div></li>
                        <li><span>4</span><div><b>Encurtar a linha de corte</b><p>{fmt(result.totalCutLength / 100, 2)} m de linha de corte calculada.</p></div></li>
                        <li><span>5</span><div><b>Preservar regiões livres</b><p>{analysis.largestOffcut ? `Maior região livre deste plano: ${fmt(analysis.largestOffcut.w, 2)} × ${fmt(analysis.largestOffcut.h, 2)} cm.` : "Nenhuma região livre retangular registrada."}</p></div></li>
                      </ol>
                      <div className="proof-note"><b>{fmt(result.solver.exploredStates, 0)} estados de busca expandidos</b><p>Depois dessas expansões, o algoritmo selecionou o melhor resultado completo mantido pelo feixe segundo os critérios definidos. Só a quantidade de chapas pode ter prova matemática.</p></div>
                      <button className="button secondary full-button" onClick={() => setActiveView("analysis")}>Ver análise completa →</button>
                    </aside>
                  </div>

                  <div className="production-tables print-area">
                    <section className="data-card">
                      <div className="data-card-head"><div><span className="kicker">MARCAÇÃO DAS PEÇAS</span><h3>Coordenadas finais</h3></div><small>{activeSheet.placements.length} peças nesta chapa</small></div>
                      <div className="table-scroll" tabIndex={0} aria-label="Tabela de coordenadas das peças; role horizontalmente se necessário">
                        <table>
                          <thead><tr><th>Cód.</th><th>Peça</th><th>Origem X (cm)</th><th>Origem Y (cm)</th><th>Medida na chapa (cm)</th><th>Medida pedida (cm)</th><th>Orientação</th></tr></thead>
                          <tbody>{[...activeSheet.placements].sort((a, b) => a.y - b.y || a.x - b.x).map((piece) => <tr key={piece.code}><td><b className="code-chip" style={{ backgroundColor: piece.color }}>{piece.code}</b></td><td>{piece.name}</td><td className="mono">{fmt(piece.x, 2)} cm</td><td className="mono">{fmt(piece.y, 2)} cm</td><td className="mono"><b>{fmt(piece.placedWidth, 2)} × {fmt(piece.placedHeight, 2)}</b></td><td className="mono">{fmt(piece.width, 2)} × {fmt(piece.height, 2)}</td><td>{piece.rotated ? <span className="status-chip rotated">↻ Girada 90°</span> : <span className="status-chip">Original</span>}</td></tr>)}</tbody>
                        </table>
                      </div>
                    </section>

                    <section className="data-card cut-table-card">
                      <div className="data-card-head"><div><span className="kicker">EXECUÇÃO NA MÁQUINA</span><h3>Sequência de cortes</h3></div><small>Cotas globais e regulagem local do subpainel</small></div>
                      <div className="table-scroll" tabIndex={0} aria-label="Tabela da sequência de cortes; role horizontalmente se necessário">
                        <table className="cut-table">
                          <thead><tr><th>Ordem</th><th>Operação</th><th>Subpainel</th><th>Depende</th><th>Face acabada global</th><th>Trecho global</th><th>Regulagem local</th><th>Perda</th><th>Extensão</th><th>Libera</th></tr></thead>
                          <tbody>{activeSheet.cuts.map((cut) => <tr key={cut.order} className={selectedCutOrder === cut.order ? "selected" : ""}><td><button className="cut-order" type="button" onClick={() => highlightCutFromTable(cut.order)} aria-label={`Destacar corte ${cut.order}`} aria-pressed={selectedCutOrder === cut.order}>{cut.order}</button></td><td>{cut.kind === "trim" ? <span className="status-chip trim">Refilo</span> : <span>Retirada</span>}<small>{cut.kind === "production" ? `corte ${cut.stage === 1 ? "primário" : "secundário"} · ` : ""}{cut.axis === "vertical" ? "vertical" : "horizontal"}</small></td><td><b>{cut.regionId}</b><small className="mono">origem {fmt(cut.parentRect.x, 2)}, {fmt(cut.parentRect.y, 2)}<br />{fmt(cut.parentRect.w, 2)} × {fmt(cut.parentRect.h, 2)} cm</small></td><td className="mono">{cut.dependsOn ? `#${cut.dependsOn}` : "base"}</td><td className="mono"><b>{cutCoordinate(cut)}</b></td><td className="mono">{cutSpan(cut)}</td><td className="mono"><b>{fmt(cut.localBladeOffset, 3)} cm</b><small>centro da lâmina desde a borda {cut.referenceEdge === "left" ? "esquerda" : "superior"}<br />face: {fmt(cut.localFinishedOffset, 2)} cm</small></td><td><b>{kerfDirection(cut)}</b><small>{fmt(cut.kerf, 2)} cm</small></td><td className="mono">{fmt(cut.length, 2)} cm</td><td>{cut.releasedPieceCodes.length ? cut.releasedPieceCodes.map((code) => <span className="released-code" key={code}>{code}</span>) : "—"}</td></tr>)}</tbody>
                        </table>
                      </div>
                      {activeSheet.alreadyFreePieceCodes.length > 0 && <p className="already-free-note"><b>Dispensam novo corte:</b> {activeSheet.alreadyFreePieceCodes.join(", ")}. Essas peças já ocupam integralmente a região disponível.</p>}
                      <p className="table-note"><b>Face acabada global</b> é a coordenada absoluta da face final, medida desde a origem (0,0) da chapa. <b>Regulagem local</b> mede o centro da lâmina a partir da borda indicada do subpainel. O sinal da perda mostra o lado em que a espessura da serra deve consumir material.</p>
                    </section>
                  </div>
                </>
              )}
            </>
          )}
        </section>
      )}

      {activeView === "analysis" && result && resultContext && analysis && (
        <section className="screen analysis-screen" aria-labelledby="analysis-title">
          <div className="screen-heading">
            <div><span className="kicker">AUDITORIA DO CÁLCULO</span><h2 id="analysis-title">Por que esta solução foi escolhida</h2><p>Prova, critérios e limites apresentados sem esconder o que é heurístico.</p></div>
            <button className="button dark" onClick={() => setActiveView("plan")}>Voltar ao plano</button>
          </div>

          {planStale && <div className="stale-banner danger"><b>Análise vinculada ao cálculo anterior.</b><span>Os números abaixo pertencem ao snapshot {resultContext.projectName}. Recalcule os dados atuais antes de usar esta auditoria.</span><button className="button primary" onClick={() => setActiveView("input")}>Ir para entrada</button></div>}

          <div className="proof-hero">
            <div className="proof-seal"><span>{result.solver.optimalSheetCount ? "MÍNIMO" : "MELHOR"}</span><strong>{result.sheets.length}</strong><small>{result.sheets.length === 1 ? "chapa" : "chapas"}</small></div>
            <div><span className="kicker">RESULTADO PRINCIPAL</span><h3>{result.solver.optimalSheetCount ? "Quantidade mínima de chapas comprovada" : "Melhor quantidade encontrada pela busca"}</h3><p>O limite inferior do problema é {result.lowerBound} {result.lowerBound === 1 ? "chapa" : "chapas"}. O plano produzido usa {result.sheets.length}; {result.solver.optimalSheetCount ? "como os dois valores são iguais, nenhuma disposição válida pode usar menos chapas." : "como os valores ainda diferem, o sistema não declara prova de mínimo."}</p></div>
          </div>

          <div className="analysis-grid">
            <section className="analysis-card">
              <span className="kicker">LIMITES MATEMÁTICOS</span><h3>O que é comprovado</h3>
              <dl><div><dt>Limite somente por área</dt><dd>{analysis.areaLowerBound} {analysis.areaLowerBound === 1 ? "chapa" : "chapas"}</dd></div><div><dt>Limite inferior combinado</dt><dd>{result.lowerBound} {result.lowerBound === 1 ? "chapa" : "chapas"}</dd></div><div><dt>Chapas do resultado</dt><dd>{result.sheets.length}</dd></div><div><dt>Conclusão</dt><dd>{result.solver.optimalSheetCount ? "mínimo comprovado" : "sem prova de mínimo"}</dd></div></dl>
              <p>O sistema usa o maior entre o limite por área útil e um limite por incompatibilidade entre peças que não podem compartilhar a mesma chapa, considerando as rotações permitidas.</p>
            </section>

            <section className="analysis-card">
              <span className="kicker">BUSCA SECUNDÁRIA</span><h3>O que é otimizado</h3>
              <dl><div><dt>Método</dt><dd>{result.solver.method}</dd></div><div><dt>Estados avaliados</dt><dd>{fmt(result.solver.exploredStates, 0)}</dd></div><div><dt>Peças giradas</dt><dd>{analysis.rotatedCount} de {result.totalPieces}</dd></div><div><dt>Validação</dt><dd>{result.solver.valid ? "aprovada" : "falhou"}</dd></div></dl>
              <p>A busca testa cada rotação permitida, quatro cantos e dois sentidos do primeiro corte. Ela mantém os melhores estados para avançar sem explodir o tempo de cálculo.</p>
            </section>
          </div>

          <section className="decision-card">
            <div><span className="kicker">HIERARQUIA DA DECISÃO</span><h3>Um critério só entra depois do empate anterior</h3></div>
            <ol><li><b>01</b><span>Menos chapas</span><small>objetivo principal</small></li><li><b>02</b><span>Mais área nas primeiras chapas</span><small>esgota encaixes antes de abrir outra</small></li><li><b>03</b><span>Menos cortes</span><small>reduz manuseio</small></li><li><b>04</b><span>Menor linha de corte</span><small>reduz a soma dos segmentos cortados</small></li><li><b>05</b><span>Regiões livres maiores</span><small>preserva sobras retangulares</small></li><li><b>06</b><span>Menos fragmentação</span><small>evita sobras pulverizadas</small></li></ol>
          </section>

          <section className="analysis-card sheet-audit">
            <div className="data-card-head"><div><span className="kicker">DESEMPENHO POR CHAPA</span><h3>Preenchimento em ordem</h3></div><small>A taxa usa a área total comprada</small></div>
            <div className="sheet-bars">{analysis.sheetStats.map((stat) => <div key={stat.index}><div><b>Chapa {stat.index + 1}</b><span>{fmt(stat.utilization)}% bruto · {fmt(stat.usableOccupancy)}% da área útil</span></div><div className="sheet-bar" role="progressbar" aria-label={`Aproveitamento bruto da chapa ${stat.index + 1}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(stat.utilization)} aria-valuetext={`${fmt(stat.utilization)} por cento`}><i style={{ width: `${Math.min(100, stat.utilization)}%` }} /></div><small>{fmt(stat.usedArea / 10000, 2)} m² de peças</small></div>)}</div>
          </section>

          <div className="analysis-grid bottom">
            <section className="analysis-card"><span className="kicker">APROVEITAMENTO</span><h3>{targetReached ? `Meta de ${fmt(planTarget)}% atingida` : `Por que a meta de ${fmt(planTarget)}% não foi atingida`}</h3><p>{targetReached ? `As peças ocupam ${fmt(result.efficiency)}% da área total das chapas compradas.` : result.solver.optimalSheetCount ? `O lote já usa o mínimo de chapas; apenas reposicionar as mesmas peças não muda a taxa bruta de ${fmt(result.efficiency)}%. Para chegar à meta sem outra chapa, seriam necessários pelo menos ${fmt(minimumAdditionalArea / 10000, 2)} m² de peças compatíveis nas sobras.` : `A taxa atual é ${fmt(result.efficiency)}%. Uma busca mais longa só elevará a taxa bruta se encontrar um plano com menos chapas. Combinar outro lote também pode ajudar, desde que as novas peças caibam sem aumentar a quantidade de chapas.`}</p></section>
            <section className="analysis-card"><span className="kicker">MAIOR REGIÃO LIVRE DESTE PLANO</span><h3>{analysis.largestOffcut ? `${fmt(analysis.largestOffcut.w, 2)} × ${fmt(analysis.largestOffcut.h, 2)} cm` : "Nenhuma região registrada"}</h3><p>{analysis.largestOffcut ? `Retângulo livre na chapa ${analysis.largestOffcut.sheetIndex + 1}, origem X ${fmt(analysis.largestOffcut.x, 2)} cm e Y ${fmt(analysis.largestOffcut.y, 2)} cm, com ${fmt(analysis.largestOffcut.area / 10000, 2)} m².` : "Nenhuma região livre retangular foi registrada após os cortes."}</p></section>
          </div>

          <div className="method-disclaimer"><b>Limite da afirmação</b><p>Quando o resultado alcança o limite inferior, o número de chapas é matematicamente mínimo. Depois de expandir {fmt(result.solver.exploredStates, 0)} estados parciais, a busca em feixe selecionou o melhor resultado completo que manteve segundo os critérios definidos. Sequência, metragem e formato das sobras não são apresentados como ótimo global comprovado.</p></div>
        </section>
      )}
    </main>
  );
}
