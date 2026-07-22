"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import BrandMark from "./components/brand-mark";
import Link from "next/link";
import TechnicalCanvas from "./technical-canvas";
import type { CutLine, OptimizationResult, PieceRow, RotationMode, CutStrategy } from "./optimizer";

type ProjectSnapshot = {
  projectName: string;
  clientName: string;
  material: string;
  boardWidth: number;
  boardHeight: number;
  kerf: number;
  trim: number;
  utilizationTarget: number;
  strategy?: CutStrategy;
  sheetPrice: number;
  cutPrice: number;
  rows: PieceRow[];
};
type ResultContext = ProjectSnapshot & { signature: string; generatedAt: string };
type SavedProject = { id: string; updatedAt: string; data: ProjectSnapshot };
type AppView = "input" | "plan";

const STORAGE_KEY = "rendechapa-projetos-v1";
const LEGACY_STORAGE_KEYS = ["riscou-projetos-v1", "plano-corte-projetos-v1"];
const PALETTE = ["#efb45f", "#79b9a7", "#83a0d1", "#d28b80", "#a38dcb", "#a9ba70"];
const DEFAULT_PIECES: PieceRow[] = [];

const MDF_PRESETS = [
  { label: "0,6 mm", value: "MDF 0,6 mm" },
  { label: "1,5 mm", value: "MDF 1.5 mm" },
  { label: "18 mm", value: "MDF 18 mm" },
  { label: "20 mm", value: "MDF 20 mm" },
];

const BOARD_PRESETS = [
  { label: "275 × 185 cm", w: 275, h: 185 },
  { label: "185 × 275 cm", w: 185, h: 275 },
  { label: "244 × 122 cm", w: 244, h: 122 },
  { label: "275 × 183 cm", w: 275, h: 183 },
];

const KERF_PRESETS = [
  { label: "0,3 cm (3 mm)", value: 0.3 },
  { label: "0,6 cm (6 mm)", value: 0.6 },
  { label: "0,9 cm (9 mm)", value: 0.9 },
];

const CUT_UTILIZATION_PRESETS = [
  { label: "35%", value: 35, desc: "Aproveitamento mínimo (35%)" },
  { label: "50%", value: 50, desc: "Aproveitamento moderado (50%)" },
  { label: "100%", value: 100, desc: "Aproveitamento máximo (100%)" },
];

const STRATEGIES = [
  {
    id: "economica",
    name: "Mais econômica",
    desc: "Foca em preencher a chapa com o máximo de peças antes de abrir a próxima.",
  },
  {
    id: "equilibrada",
    name: "Equilibrada",
    desc: "Foca em manter um bom aproveitamento da chapa, mas facilitando a execução dos cortes.",
  },
  {
    id: "facil",
    name: "Mais fácil",
    desc: "Prioriza a facilidade e menor número de cortes, aceitando um pouco mais de sobra.",
  },
] as const;

const fmt = (value: number, digits = 1) => new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 0,
  maximumFractionDigits: digits,
}).format(value);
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

function optimizeInWorker(rows: PieceRow[], boardWidth: number, boardHeight: number, kerf: number, trim: number, strategy: CutStrategy) {
  return fetch("/api/optimizer", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rows, boardWidth, boardHeight, kerf, trim, strategy }),
  }).then(async (response) => {
    const data = await response.json() as OptimizationResult & { error?: string };
    if (response.status === 401) {
      window.location.assign("/entrar?retorno=%2Fferramenta");
      throw new Error("Sua sessão expirou.");
    }
    if (response.status === 402) {
      window.location.assign("/assinar?retorno=%2Fferramenta");
      throw new Error("Seu período de acesso terminou.");
    }
    if (!response.ok) throw new Error(data.error || "Não foi possível calcular o plano agora.");
    return data;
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
  const [projectName, setProjectName] = useState("Novo Projeto");
  const [clientName, setClientName] = useState("");
  const [material, setMaterial] = useState("MDF 18 mm");
  const [boardWidth, setBoardWidth] = useState(275);
  const [boardHeight, setBoardHeight] = useState(185);
  const [kerf, setKerf] = useState(0.3);
  const [trim, setTrim] = useState(0);
  const [utilizationTarget, setUtilizationTarget] = useState(100);
  const [strategy, setStrategy] = useState<CutStrategy>("equilibrada");
  const [sheetPrice, setSheetPrice] = useState(0);
  const [cutPrice, setCutPrice] = useState(0);
  const [rows, setRows] = useState<PieceRow[]>(DEFAULT_PIECES);
  const [result, setResult] = useState<OptimizationResult | null>(null);
  const [resultContext, setResultContext] = useState<ResultContext | null>(null);
  const [activeView, setActiveView] = useState<AppView>("input");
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
    strategy,
    sheetPrice,
    cutPrice,
    rows,
  }), [projectName, clientName, material, boardWidth, boardHeight, kerf, trim, utilizationTarget, strategy, sheetPrice, cutPrice, rows]);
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
    setIsOptimizing(false);
  }, []);

  const totalRequested = rows.reduce((sum, row) => sum + Math.max(0, Math.floor(row.qty || 0)), 0);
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

  const newProject = () => {
    setProjectName("Novo Projeto");
    setClientName("");
    setMaterial("MDF 18 mm");
    setBoardWidth(275);
    setBoardHeight(185);
    setKerf(0.3);
    setTrim(0);
    setUtilizationTarget(100);
    setStrategy("equilibrada");
    setSheetPrice(0);
    setCutPrice(0);
    setRows([]);
    setResult(null);
    setResultContext(null);
    setActiveProjectId(null);
    setActiveView("input");
    setError("");
    flash("Novo projeto criado (zerado).");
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
      strategy: data.strategy ?? "equilibrada",
      sheetPrice: 0,
      cutPrice: 0,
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
    setStrategy(loadedSnapshot.strategy ?? "equilibrada");
    setSheetPrice(0);
    setCutPrice(0);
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
    let nextResult: OptimizationResult;
    try {
      nextResult = await optimizeInWorker(normalizedRows, loadedSnapshot.boardWidth, loadedSnapshot.boardHeight, loadedSnapshot.kerf, loadedSnapshot.trim, loadedSnapshot.strategy ?? "equilibrada");
    } catch (requestError) {
      if (runId === optimizationRunRef.current) {
        setIsOptimizing(false);
        setError(requestError instanceof Error ? requestError.message : "Não foi possível recalcular o projeto.");
      }
      return;
    }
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

  const handleStrategyChange = (newStrategy: CutStrategy) => {
    setStrategy(newStrategy);
    if (result) {
      calculate(newStrategy, true);
    }
  };

  const calculate = async (forcedStrategy?: CutStrategy, skipViewTransition = false) => {
    if (!forcedStrategy && result && resultContext && !planStale) {
      if (!skipViewTransition) {
        setActiveView("plan");
        window.setTimeout(() => resultTitleRef.current?.focus(), 40);
      }
      return;
    }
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
    if (!Number.isFinite(utilizationTarget) || utilizationTarget < 1 || utilizationTarget > 100) {
      setError("Confira a meta de aproveitamento.");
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
    const activeStrategy = forcedStrategy || strategy;
    const context: ProjectSnapshot = {
      ...currentSnapshot,
      strategy: activeStrategy,
    };
    const requestSignature = projectSignature(context);
    setIsOptimizing(true);
    const runId = ++optimizationRunRef.current;
    let nextResult: OptimizationResult;
    try {
      nextResult = await optimizeInWorker(rows, boardWidth, boardHeight, kerf, trim, activeStrategy);
    } catch (requestError) {
      if (runId === optimizationRunRef.current) {
        setIsOptimizing(false);
        setError(requestError instanceof Error ? requestError.message : "Não foi possível calcular o plano.");
      }
      return;
    }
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
    if (!skipViewTransition) {
      setActiveView("plan");
      window.setTimeout(() => resultTitleRef.current?.focus(), 40);
    }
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
          <BrandMark className="brand-mark" />
          <div><h1>RendeChapa</h1><p>Precisão para produção</p></div>
        </div>
        <nav className="app-tabs" aria-label="Etapas do projeto">
          <button aria-current={activeView === "input" ? "page" : undefined} className={activeView === "input" ? "active" : ""} onClick={() => setActiveView("input")}><span>01</span> Entrada</button>
          <button aria-current={activeView === "plan" ? "page" : undefined} className={activeView === "plan" ? "active" : ""} onClick={() => setActiveView("plan")}><span>02</span> Plano</button>
        </nav>
        <div className="local-status"><i /> <Link href="/painel">Ver painel</Link></div>
      </header>

      <section className="project-bar" aria-label="Identificação do projeto">
        <label className="project-name-field"><span>Projeto</span><input value={projectName} onChange={(event) => setProjectName(event.target.value)} /></label>
        <label><span>Cliente</span><input placeholder="Nome do cliente" value={clientName} onChange={(event) => setClientName(event.target.value)} /></label>
        <div className="project-actions">
          <button className="button primary" type="button" onClick={newProject}>+ Novo Projeto</button>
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
            <button className="button primary large" type="button" onClick={() => calculate()} disabled={isOptimizing}>{isOptimizing ? "Calculando…" : "Gerar plano técnico"}<b aria-hidden="true">→</b></button>
          </div>

          {planStale && <div className="stale-banner"><b>O plano salvo está desatualizado.</b><span>Você alterou dados do projeto. O desenho anterior continua fiel ao snapshot antigo, mas exportação e impressão ficam bloqueadas até recalcular.</span></div>}
          {error && <div className="error-message" role="alert"><b>Não foi possível continuar</b><span>{error}</span></div>}

          <div className="input-grid">
            <section className="form-card" aria-labelledby="stock-title">
              <div className="card-heading"><span className="card-number">01</span><div><h3 id="stock-title">Chapa e máquina</h3><p>Medidas em centímetros</p></div></div>
              
              <label className="field full">
                <span>Material / espessura</span>
                <input value={material} onChange={(event) => setMaterial(event.target.value)} placeholder="Ex.: MDF 18 mm" />
                <div className="preset-chips" aria-label="Opções de MDF">
                  {MDF_PRESETS.map((mdf) => (
                    <button
                      key={mdf.label}
                      type="button"
                      className={`chip-button ${material === mdf.value ? "active" : ""}`}
                      onClick={() => setMaterial(mdf.value)}
                    >
                      {mdf.label}
                    </button>
                  ))}
                </div>
              </label>

              <div className="field full" style={{ marginBottom: "12px" }}>
                <span>Mais opções para chapa</span>
                <div className="preset-chips" aria-label="Opções de dimensões de chapa">
                  {BOARD_PRESETS.map((bp) => (
                    <button
                      key={bp.label}
                      type="button"
                      className={`chip-button ${boardWidth === bp.w && boardHeight === bp.h ? "active" : ""}`}
                      onClick={() => {
                        setBoardWidth(bp.w);
                        setBoardHeight(bp.h);
                      }}
                    >
                      {bp.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-row">
                <label className="field"><span>Comprimento da chapa</span><div className="unit-input"><input type="number" min="1" step="0.1" value={boardWidth} onChange={(event) => setBoardWidth(Number(event.target.value))} /><em>cm</em></div></label>
                <label className="field"><span>Largura da chapa</span><div className="unit-input"><input type="number" min="1" step="0.1" value={boardHeight} onChange={(event) => setBoardHeight(Number(event.target.value))} /><em>cm</em></div></label>
              </div>

              <div className="field-row">
                <label className="field">
                  <span>Espessura da serra</span>
                  <div className="unit-input"><input type="number" min="0" step="0.01" value={kerf} onChange={(event) => setKerf(Number(event.target.value))} /><em>cm</em></div>
                  <div className="preset-chips" aria-label="Opções de serra">
                    {KERF_PRESETS.map((kp) => (
                      <button
                        key={kp.label}
                        type="button"
                        className={`chip-button ${kerf === kp.value ? "active" : ""}`}
                        onClick={() => setKerf(kp.value)}
                      >
                        {kp.label}
                      </button>
                    ))}
                  </div>
                </label>
                <label className="field"><span>Refilo por borda</span><div className="unit-input"><input type="number" min="0" step="0.1" value={trim} onChange={(event) => setTrim(Number(event.target.value))} /><em>cm</em></div><small>Aplicado nos quatro lados</small></label>
              </div>

              <div className="field full" style={{ marginTop: "14px" }}>
                <span>Corte / Aproveitamento da chapa</span>
                <div className="preset-chips" aria-label="Opções de corte da chapa">
                  {CUT_UTILIZATION_PRESETS.map((cup) => (
                    <button
                      key={cup.label}
                      type="button"
                      className={`chip-button ${utilizationTarget === cup.value ? "active" : ""}`}
                      onClick={() => setUtilizationTarget(cup.value)}
                    >
                      {cup.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            <section className="form-card" aria-labelledby="budget-title">
              <div className="card-heading"><span className="card-number">02</span><div><h3 id="budget-title">Estratégia de corte</h3><p>Objetivo do cálculo</p></div></div>
              <div className="field full" style={{ marginBottom: "18px" }}>
                <span>Estratégia de otimização</span>
                <div className="strategy-group">
                  {STRATEGIES.map((strat) => (
                    <div
                      key={strat.id}
                      className={`strategy-option ${strategy === strat.id ? "active" : ""}`}
                      onClick={() => handleStrategyChange(strat.id)}
                    >
                      <input
                        type="radio"
                        name="strategy"
                        className="strategy-radio"
                        checked={strategy === strat.id}
                        onChange={() => handleStrategyChange(strat.id)}
                      />
                      <div className="strategy-info">
                        <span className="strategy-name">{strat.name}</span>
                        <span className="strategy-desc">{strat.desc}</span>
                      </div>
                    </div>
                  ))}
                </div>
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
              {rows.length === 0 ? (
                <div className="empty-parts-notice">
                  <p>Nenhuma peça adicionada ainda neste projeto.</p>
                  <button className="button primary" type="button" onClick={addRow}>+ Adicionar primeira peça</button>
                </div>
              ) : (
                rows.map((row, index) => (
                  <div className="part-row" key={row.id}>
                    <span className="part-code" style={{ backgroundColor: row.color }}>{alphaLabel(index + 1)}</span>
                    <input aria-label={`Nome da peça ${index + 1}`} value={row.name} onChange={(event) => updateRow(row.id, "name", event.target.value)} />
                    <label><span>Comprimento</span><div className="compact-unit"><input aria-label={`Comprimento de ${row.name}`} type="number" min="0.1" step="0.1" value={row.width} onChange={(event) => updateRow(row.id, "width", Number(event.target.value))} /><em>cm</em></div></label>
                    <label><span>Largura</span><div className="compact-unit"><input aria-label={`Largura de ${row.name}`} type="number" min="0.1" step="0.1" value={row.height} onChange={(event) => updateRow(row.id, "height", Number(event.target.value))} /><em>cm</em></div></label>
                    <label><span>Quantidade</span><input aria-label={`Quantidade de ${row.name}`} type="number" min="1" step="1" value={row.qty} onChange={(event) => updateRow(row.id, "qty", Number(event.target.value))} /></label>
                    <label><span>Rotação / veio</span><select aria-label={`Rotação de ${row.name}`} value={row.rotation} onChange={(event) => updateRow(row.id, "rotation", event.target.value)}><option value="free">Livre — pode girar</option><option value="locked">Fixa — respeitar veio</option></select></label>
                    <button className="remove-button" type="button" aria-label={`Remover ${row.name}`} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>×</button>
                  </div>
                ))
              )}
            </div>
            <div className="parts-footer"><p>O motor preenche a chapa atual antes de abrir a próxima e só gira peças marcadas como livres.</p><button className="button primary" type="button" onClick={() => calculate()} disabled={isOptimizing}>{isOptimizing ? "Calculando…" : "Otimizar e gerar plano"}<b aria-hidden="true">→</b></button></div>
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
                <article><span>Operações</span><strong>{result.totalCutCount}</strong><small>{fmt(result.totalCutLength / 100, 2)} m lineares</small></article>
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
                        {resultContext.strategy === "facil" ? (
                          <>
                            <li><span>1</span><div><b>Menor número de chapas</b><p>{result.solver.optimalSheetCount ? `${result.sheets.length} é o mínimo comprovado pelo limite geométrico.` : `${result.sheets.length} foi o menor total encontrado pela busca.`}</p></div></li>
                            <li><span>2</span><div><b>Reduzir operações (cortes)</b><p>A prioridade foi minimizar a quantidade de cortes para facilitar o trabalho na serra.</p></div></li>
                            <li><span>3</span><div><b>Encurtar a linha de corte</b><p>Minimiza a metragem linear cortada para poupar desgaste e tempo.</p></div></li>
                            <li><span>4</span><div><b>Esgotar encaixes</b><p>Preenchimento da chapa balanceado com a facilidade de corte.</p></div></li>
                            <li><span>5</span><div><b>Preservar regiões livres</b><p>{analysis.largestOffcut ? `Maior região livre deste plano: ${fmt(analysis.largestOffcut.w, 2)} × ${fmt(analysis.largestOffcut.h, 2)} cm.` : "Nenhuma região livre retangular registrada."}</p></div></li>
                          </>
                        ) : resultContext.strategy === "economica" ? (
                          <>
                            <li><span>1</span><div><b>Menor número de chapas</b><p>{result.solver.optimalSheetCount ? `${result.sheets.length} é o mínimo comprovado pelo limite geométrico.` : `${result.sheets.length} foi o menor total encontrado pela busca.`}</p></div></li>
                            <li><span>2</span><div><b>Aproveitamento máximo</b><p>A busca focou em preencher cada chapa com o máximo de peças antes de abrir a próxima.</p></div></li>
                            <li><span>3</span><div><b>Preservar regiões livres</b><p>Mantém as sobras no maior tamanho retangular possível para reutilização.</p></div></li>
                            <li><span>4</span><div><b>Reduzir operações</b><p>Cortes de produção e refilos organizados em sequência.</p></div></li>
                            <li><span>5</span><div><b>Encurtar a linha de corte</b><p>{fmt(result.totalCutLength / 100, 2)} m de linha de corte calculada.</p></div></li>
                          </>
                        ) : (
                          <>
                            <li><span>1</span><div><b>Menor número de chapas</b><p>{result.solver.optimalSheetCount ? `${result.sheets.length} é o mínimo comprovado pelo limite geométrico.` : `${result.sheets.length} foi o menor total encontrado pela busca.`}</p></div></li>
                            <li><span>2</span><div><b>Esgotar encaixes</b><p>A busca buscou preencher bem as chapas mas mantendo cortes fáceis de executar.</p></div></li>
                            <li><span>3</span><div><b>Reduzir operações</b><p>{result.totalCutCount} cortes para reduzir o manuseio na oficina.</p></div></li>
                            <li><span>4</span><div><b>Encurtar a linha de corte</b><p>{fmt(result.totalCutLength / 100, 2)} m de linha de corte calculada.</p></div></li>
                            <li><span>5</span><div><b>Preservar regiões livres</b><p>{analysis.largestOffcut ? `Maior região livre deste plano: ${fmt(analysis.largestOffcut.w, 2)} × ${fmt(analysis.largestOffcut.h, 2)} cm.` : "Nenhuma região livre retangular registrada."}</p></div></li>
                          </>
                        )}
                      </ol>
                      <div className="proof-note"><b>{fmt(result.solver.exploredStates, 0)} estados de busca expandidos</b><p>Depois dessas expansões, o algoritmo selecionou o melhor resultado completo mantido pelo feixe segundo os critérios definidos. Só a quantidade de chapas pode ter prova matemática.</p></div>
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

      {/* A tela de Análise foi removida */}
    </main>
  );
}
