"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { optimize, type OptimizationResult, type PackedSheet, type PieceRow, type RotationMode } from "./optimizer";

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
type SavedProject = { id: string; updatedAt: string; data: ProjectSnapshot };

const STORAGE_KEY = "plano-corte-projetos-v1";
const PALETTE = ["#f0b35f", "#75b6a5", "#7f9ccf", "#ce877d", "#9e8ac8", "#a8b76d"];
const DEFAULT_PIECES: PieceRow[] = [
  { id: 1, name: "Peça 35 × 70", width: 35, height: 70, qty: 4, color: PALETTE[0], rotation: "free" },
  { id: 2, name: "Peça 70 × 65", width: 70, height: 65, qty: 7, color: PALETTE[1], rotation: "free" },
  { id: 3, name: "Peça 100 × 45", width: 100, height: 45, qty: 6, color: PALETTE[2], rotation: "free" },
];

const fmt = (value: number, digits = 1) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(value);
const money = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const normalizeHeader = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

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

function BoardPlan({ sheet, index, boardWidth, boardHeight, trim, utilizationTarget }: { sheet: PackedSheet; index: number; boardWidth: number; boardHeight: number; trim: number; utilizationTarget: number }) {
  const breakdown = useMemo(() => {
    const map = new Map<string, number>();
    sheet.placements.forEach((piece) => map.set(piece.name, (map.get(piece.name) ?? 0) + 1));
    return Array.from(map.entries());
  }, [sheet]);
  const usedArea = sheet.placements.reduce((sum, piece) => sum + piece.width * piece.height, 0);
  const sheetUtilization = boardWidth * boardHeight > 0 ? usedArea / (boardWidth * boardHeight) * 100 : 0;
  return (
    <article className="plan-card">
      <div className="plan-card-head">
        <div><span className="eyebrow">PLANO {String(index + 1).padStart(2, "0")}</span><h3>Chapa {index + 1}</h3></div>
        <div className="sheet-metrics"><span className={sheetUtilization >= utilizationTarget ? "target-hit" : "target-miss"}>{fmt(sheetUtilization)}% ocupada</span><span>{sheet.placements.length} peças</span><span>{sheet.cutCount + (trim > 0 ? 4 : 0)} cortes</span><span>{fmt((sheet.cutLength + (trim > 0 ? Math.max(0, 2 * (boardWidth + boardHeight) - 4 * trim) : 0)) / 100, 2)} m lineares</span></div>
      </div>
      <div className="board-frame">
        <div className="board-top-dimension">{fmt(boardWidth)} cm</div>
        <div className="board-side-dimension">{fmt(boardHeight)} cm</div>
        <div className="board" style={{ aspectRatio: `${boardWidth} / ${boardHeight}` }}>
          {trim > 0 && <div className="trim-guide" style={{ left: `${trim / boardWidth * 100}%`, top: `${trim / boardHeight * 100}%`, right: `${trim / boardWidth * 100}%`, bottom: `${trim / boardHeight * 100}%` }} />}
          {sheet.placements.map((piece) => (
            <div
              className="placed-piece"
              key={piece.code}
              title={`${piece.name}: ${fmt(piece.width)} × ${fmt(piece.height)} cm${piece.rotated ? " (girada)" : ""}`}
              style={{ left: `${((piece.x + trim) / boardWidth) * 100}%`, top: `${((piece.y + trim) / boardHeight) * 100}%`, width: `${(piece.placedWidth / boardWidth) * 100}%`, height: `${(piece.placedHeight / boardHeight) * 100}%`, backgroundColor: piece.color }}
            >
              <b>{piece.code}</b><span>{fmt(piece.width, 0)} × {fmt(piece.height, 0)}</span>{piece.rotated && <small>↻</small>}
            </div>
          ))}
        </div>
      </div>
      <div className="sheet-breakdown">{breakdown.map(([name, count]) => <span key={name}><b>{count}×</b> {name.replace("Peça ", "")}</span>)}</div>
    </article>
  );
}

export default function Home() {
  const [projectName, setProjectName] = useState("Cozinha — orçamento inicial");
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
  const [isOptimizing, setIsOptimizing] = useState(true);
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const optimizationRunRef = useRef(0);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { setSavedProjects(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")); } catch { setSavedProjects([]); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const runId = ++optimizationRunRef.current;
    let active = true;
    optimizeInWorker(DEFAULT_PIECES, 275, 185, 0.3, 0).then((nextResult) => {
      if (!active || runId !== optimizationRunRef.current) return;
      if (nextResult.solver.valid) setResult(nextResult);
      else setError("Não foi possível validar o plano inicial.");
      setIsOptimizing(false);
    });
    return () => { active = false; };
  }, []);

  const totalRequested = rows.reduce((sum, row) => sum + Math.max(0, Math.floor(row.qty || 0)), 0);
  const materialCost = (result?.sheets.length ?? 0) * Math.max(0, sheetPrice);
  const cuttingCost = (result?.totalCutLength ?? 0) / 100 * Math.max(0, cutPrice);
  const estimatedCost = materialCost + cuttingCost;
  const normalizedTarget = Math.min(100, Math.max(1, utilizationTarget || 80));
  const targetReached = Boolean(result && result.efficiency >= normalizedTarget);
  const minimumAdditionalArea = result ? Math.max(0, result.sheetArea * result.sheets.length * normalizedTarget / 100 - result.totalArea) : 0;
  const targetBoardHeight = result && result.sheets.length > 0 && boardWidth > 0
    ? Math.floor(result.totalArea / (result.sheets.length * boardWidth * (normalizedTarget / 100)) * 10) / 10
    : 0;

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  };
  const snapshot = (): ProjectSnapshot => ({ projectName, clientName, material, boardWidth, boardHeight, kerf, trim, utilizationTarget, sheetPrice, cutPrice, rows });
  const updateRow = (id: number, field: keyof PieceRow, value: string | number) => setRows((current) => current.map((row) => row.id === id ? { ...row, [field]: value } : row));
  const addRow = () => {
    const id = Math.max(0, ...rows.map((row) => row.id)) + 1;
    setRows((current) => [...current, { id, name: `Peça ${id}`, width: 40, height: 40, qty: 1, color: PALETTE[(id - 1) % PALETTE.length], rotation: "free" }]);
  };

  const saveProject = () => {
    const id = activeProjectId ?? `project-${Date.now()}`;
    const entry: SavedProject = { id, updatedAt: new Date().toISOString(), data: snapshot() };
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
    const normalizedRows = data.rows.map((row, index) => ({ ...row, rotation: row.rotation ?? "free", color: row.color ?? PALETTE[index % PALETTE.length] }));
    setError("");
    setIsOptimizing(true);
    const runId = ++optimizationRunRef.current;
    const nextResult = await optimizeInWorker(normalizedRows, data.boardWidth, data.boardHeight, data.kerf, data.trim ?? 0);
    if (runId !== optimizationRunRef.current) return;
    setIsOptimizing(false);
    if (!nextResult.solver.valid) { setError("O projeto salvo contém uma combinação que não pôde ser validada. Confira medidas, refilo e rotação."); return; }
    setProjectName(data.projectName); setClientName(data.clientName); setMaterial(data.material);
    setBoardWidth(data.boardWidth); setBoardHeight(data.boardHeight); setKerf(data.kerf); setTrim(data.trim ?? 0);
    setUtilizationTarget(data.utilizationTarget ?? 80);
    setSheetPrice(data.sheetPrice ?? 0); setCutPrice(data.cutPrice ?? 0);
    setRows(normalizedRows);
    setResult(nextResult);
    setActiveProjectId(id); flash("Projeto carregado.");
  };

  const calculate = async () => {
    setError("");
    const usableWidth = boardWidth - trim * 2;
    const usableHeight = boardHeight - trim * 2;
    if (boardWidth <= 0 || boardHeight <= 0 || kerf < 0 || trim < 0 || usableWidth <= 0 || usableHeight <= 0) { setError("Confira as medidas da chapa, o refilo e a espessura da serra."); return; }
    const validRows = rows.filter((row) => row.qty > 0 && row.width > 0 && row.height > 0);
    if (!validRows.length) { setError("Adicione pelo menos uma peça com medidas e quantidade válidas."); return; }
    const invalid = validRows.find((row) => {
      const normal = row.width <= usableWidth && row.height <= usableHeight;
      const rotated = row.rotation === "free" && row.height <= usableWidth && row.width <= usableHeight;
      return !normal && !rotated;
    });
    if (invalid) { setError(`${invalid.name} não cabe na área útil da chapa.`); return; }
    setIsOptimizing(true);
    const runId = ++optimizationRunRef.current;
    const nextResult = await optimizeInWorker(validRows, boardWidth, boardHeight, kerf, trim);
    if (runId !== optimizationRunRef.current) return;
    setIsOptimizing(false);
    if (!nextResult.solver.valid) { setError("Não foi possível gerar um plano geometricamente válido. Revise as medidas e tente novamente."); return; }
    setResult(nextResult);
    window.setTimeout(() => document.getElementById("resultado")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const exportParts = () => {
    const content = ["nome;comprimento_cm;largura_cm;quantidade;rotacao", ...rows.map((row) => `"${row.name.replace(/"/g, '""')}";${row.width};${row.height};${row.qty};${row.rotation === "free" ? "livre" : "fixa"}`)].join("\n");
    downloadText(`${projectName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-pecas.csv`, content);
  };
  const exportProduction = () => {
    const lines = ["chapa;codigo;peca;comprimento_cm;largura_cm;girada"];
    result?.sheets.forEach((sheet, sheetIndex) => sheet.placements.forEach((piece) => lines.push(`${sheetIndex + 1};${piece.code};"${piece.name.replace(/"/g, '""')}";${piece.width};${piece.height};${piece.rotated ? "sim" : "nao"}`)));
    downloadText(`${projectName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-producao.csv`, lines.join("\n"));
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
      if ([nameIndex, widthIndex, heightIndex, qtyIndex].some((index) => index < 0)) throw new Error("Use as colunas nome, comprimento_cm, largura_cm e quantidade.");
      const imported = lines.slice(1).map((line, index) => {
        const cells = line.split(delimiter).map((cell) => cell.trim().replace(/^"|"$/g, ""));
        const rotationValue = rotationIndex >= 0 ? normalizeHeader(cells[rotationIndex] ?? "") : "livre";
        return { id: index + 1, name: cells[nameIndex] || `Peça ${index + 1}`, width: Number((cells[widthIndex] ?? "0").replace(",", ".")), height: Number((cells[heightIndex] ?? "0").replace(",", ".")), qty: Number(cells[qtyIndex] ?? 0), rotation: (["fixa", "fixed", "locked", "bloqueada"].includes(rotationValue) ? "locked" : "free") as RotationMode, color: PALETTE[index % PALETTE.length] };
      }).filter((row) => row.width > 0 && row.height > 0 && row.qty > 0);
      if (!imported.length) throw new Error("Nenhuma peça válida foi encontrada.");
      setRows(imported); flash(`${imported.length} tipos de peça importados.`);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Não foi possível importar o CSV."); }
  };

  return (
    <main>
      {notice && <div className="toast" role="status">{notice}</div>}
      <header className="app-header">
        <div className="brand-mark">PC</div><div><h1>Plano de Corte Pro</h1><p>Planejamento profissional para marcenaria</p></div>
        <span className="pro-badge">PRO</span><span className="status"><i /> Cálculo local e privado</span>
      </header>

      <section className="project-toolbar">
        <div className="toolbar-field grow"><label>Projeto</label><input value={projectName} onChange={(event) => setProjectName(event.target.value)} /></div>
        <div className="toolbar-field"><label>Cliente</label><input placeholder="Nome do cliente" value={clientName} onChange={(event) => setClientName(event.target.value)} /></div>
        <button className="toolbar-button primary" type="button" onClick={saveProject}>Salvar projeto</button>
        <select className="project-select" aria-label="Abrir projeto salvo" value={activeProjectId ?? ""} onChange={(event) => loadProject(event.target.value)}>
          <option value="">Abrir projeto salvo…</option>{savedProjects.map((project) => <option key={project.id} value={project.id}>{project.data.projectName}</option>)}
        </select>
      </section>

      <section className="workspace">
        <aside className="setup-panel">
          <div className="section-heading"><span className="step">01</span><div><h2>Configure o trabalho</h2><p>Estoque, máquina e custos</p></div></div>
          <div className="field-group">
            <label>Chapa e material</label>
            <input className="full-input" aria-label="Material" value={material} onChange={(event) => setMaterial(event.target.value)} />
            <div className="dimension-row">
              <div><span>Comprimento</span><div className="unit-input"><input aria-label="Comprimento da chapa" type="number" min="1" step="0.1" value={boardWidth} onChange={(event) => setBoardWidth(Number(event.target.value))} /><em>cm</em></div></div><b>×</b>
              <div><span>Largura</span><div className="unit-input"><input aria-label="Largura da chapa" type="number" min="1" step="0.1" value={boardHeight} onChange={(event) => setBoardHeight(Number(event.target.value))} /><em>cm</em></div></div>
            </div>
          </div>

          <div className="field-group machine-grid">
            <div><label htmlFor="kerf">Espessura da serra</label><div className="unit-input"><input id="kerf" type="number" min="0" step="0.1" value={kerf} onChange={(event) => setKerf(Number(event.target.value))} /><em>cm</em></div></div>
            <div><label htmlFor="trim">Refilo por borda</label><div className="unit-input"><input id="trim" type="number" min="0" step="0.1" value={trim} onChange={(event) => setTrim(Number(event.target.value))} /><em>cm</em></div></div>
            <div><label htmlFor="utilization-target">Meta de aproveitamento</label><div className="unit-input"><input id="utilization-target" type="number" min="1" max="100" step="1" value={utilizationTarget} onChange={(event) => setUtilizationTarget(Number(event.target.value))} /><em>%</em></div></div>
            <div><label htmlFor="sheet-price">Preço da chapa</label><div className="unit-input"><em>R$</em><input id="sheet-price" type="number" min="0" step="1" value={sheetPrice} onChange={(event) => setSheetPrice(Number(event.target.value))} /></div></div>
            <div><label htmlFor="cut-price">Corte por metro</label><div className="unit-input"><em>R$</em><input id="cut-price" type="number" min="0" step="0.1" value={cutPrice} onChange={(event) => setCutPrice(Number(event.target.value))} /></div></div>
          </div>

          <div className="parts-heading">
            <div><label>Lista de peças</label><span>{totalRequested} peças</span></div>
            <div className="parts-actions"><input ref={fileInputRef} className="hidden-input" type="file" accept=".csv,text/csv" onChange={(event) => { const file = event.target.files?.[0]; if (file) importCsv(file); event.target.value = ""; }} /><button type="button" onClick={() => fileInputRef.current?.click()}>Importar CSV</button><button type="button" onClick={exportParts}>Baixar CSV</button><button className="add-button" type="button" onClick={addRow}>+ Adicionar</button></div>
          </div>

          <div className="parts-list">
            {rows.map((row, index) => (
              <div className="part-row" key={row.id}>
                <div className="part-index" style={{ background: row.color }}>{String(index + 1).padStart(2, "0")}</div>
                <input className="name-input" aria-label={`Nome da peça ${index + 1}`} value={row.name} onChange={(event) => updateRow(row.id, "name", event.target.value)} />
                <button className="remove-button" type="button" aria-label={`Remover ${row.name}`} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>×</button>
                <div className="part-controls">
                  <div className="mini-field"><span>Comp.</span><input aria-label={`Comprimento de ${row.name}`} type="number" min="0.1" step="0.1" value={row.width} onChange={(event) => updateRow(row.id, "width", Number(event.target.value))} /></div>
                  <div className="mini-field"><span>Larg.</span><input aria-label={`Largura de ${row.name}`} type="number" min="0.1" step="0.1" value={row.height} onChange={(event) => updateRow(row.id, "height", Number(event.target.value))} /></div>
                  <div className="mini-field"><span>Qtd.</span><input aria-label={`Quantidade de ${row.name}`} type="number" min="1" step="1" value={row.qty} onChange={(event) => updateRow(row.id, "qty", Number(event.target.value))} /></div>
                  <div className="mini-field orientation"><span>Rotação / veio</span><select aria-label={`Rotação de ${row.name}`} value={row.rotation} onChange={(event) => updateRow(row.id, "rotation", event.target.value)}><option value="free">Livre</option><option value="locked">Fixa</option></select></div>
                </div>
              </div>
            ))}
          </div>
          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="calculate-button" type="button" onClick={calculate} disabled={isOptimizing}><span>{isOptimizing ? "Comparando alternativas…" : "Otimizar plano de corte"}</span><b>{isOptimizing ? "•••" : "→"}</b></button>
          <p className="calculation-note">Testa rotações e cortes guilhotinados, preenchendo a chapa atual antes de abrir a próxima.</p>
        </aside>

        <section className="results-panel" id="resultado">
          <div className="print-title"><h1>{projectName}</h1><p>{clientName || "Sem cliente informado"} · {material} · {new Date().toLocaleDateString("pt-BR")}</p></div>
          {isOptimizing ? (
            <div className="optimizer-loading" role="status"><i /><h2>Calculando o melhor plano</h2><p>Comparando rotações, sequências e cortes guilhotinados sem travar a interface.</p></div>
          ) : !result ? (
            <div className="optimizer-loading optimizer-failed" role="alert"><h2>Plano indisponível</h2><p>Revise as medidas informadas e execute a otimização novamente.</p></div>
          ) : (
            <>
              <div className="results-heading">
                <div className="section-heading"><span className="step dark">02</span><div><h2>Plano de produção</h2><p>{result.solver.optimalSheetCount ? "Menor quantidade possível de chapas comprovada" : "Melhor arranjo encontrado para esta lista"}</p></div></div>
                <div className="result-actions"><button className="print-button" type="button" onClick={exportProduction}>CSV de produção</button><button className="print-button strong" type="button" onClick={() => window.print()}>Imprimir / PDF</button></div>
              </div>
              <div className="summary-grid pro-summary">
                <div className="summary-card primary"><span>Chapas necessárias</span><strong>{result.sheets.length}</strong><small>{fmt(boardWidth)} × {fmt(boardHeight)} cm · {material}</small></div>
                <div className="summary-card"><span>Total de peças</span><strong>{result.totalPieces}</strong><small>plano validado · todas posicionadas</small></div>
                <div className={`summary-card utilization-card ${targetReached ? "target-reached" : "target-warning"}`}><span>Aproveitamento do lote</span><strong>{fmt(result.efficiency)}%</strong><div className="progress"><i style={{ width: `${Math.min(100, result.efficiency)}%` }} /><b title={`Meta: ${fmt(normalizedTarget)}%`} style={{ left: `${normalizedTarget}%` }} /></div><small className="target-caption">Meta: {fmt(normalizedTarget)}%{result.solver.optimalSheetCount && !targetReached ? ` · teto: ${fmt(result.efficiency)}%` : ""}</small></div>
                <div className="summary-card"><span>Operação de corte</span><strong>{result.totalCutCount}</strong><small>{fmt(result.totalCutLength / 100, 2)} metros lineares</small></div>
                <div className="summary-card cost"><span>Custo estimado</span><strong>{money(estimatedCost)}</strong><small>{money(materialCost)} material + {money(cuttingCost)} corte</small></div>
              </div>
              <div className={`result-callout utilization-callout ${targetReached ? "target-reached" : "target-miss"}`}><b>{targetReached ? `✓ Meta de ${fmt(normalizedTarget)}% atingida` : `Meta de ${fmt(normalizedTarget)}% não atingível com este lote`}</b><span>{targetReached ? `As peças ocupam ${fmt(result.efficiency)}% das chapas compradas.` : result.solver.optimalSheetCount ? <>O plano já usa o mínimo comprovado de {result.sheets.length} chapas; portanto, {fmt(result.efficiency)}% é o máximo possível somente com estas peças. Para alcançar {fmt(normalizedTarget)}% sem abrir outra chapa, faltam pelo menos {fmt(minimumAdditionalArea / 10000, 2)} m² de peças compatíveis que caibam nas sobras.{targetBoardHeight > 0 && targetBoardHeight < boardHeight && <><br />Referência por área: mantendo {fmt(boardWidth)} cm de comprimento, chapas de até {fmt(targetBoardHeight)} cm de largura atingiriam a meta; confirme a medida no estoque e recalcule o encaixe.</>}</> : `A ocupação atual é ${fmt(result.efficiency)}%. Reduzir a quantidade de chapas ou combinar este trabalho com outro lote pode elevar a taxa.`}</span></div>
              <div className="result-callout solver-callout"><b>{result.solver.optimalSheetCount ? "✓ Ótimo por quantidade" : "Plano otimizado"}</b><span>{result.solver.method} · {fmt(result.solver.exploredStates, 0)} alternativas avaliadas. Limite comprovado: {result.lowerBound} {result.lowerBound === 1 ? "chapa" : "chapas"}.<br />Área útil por chapa: {fmt((boardWidth - trim * 2) * (boardHeight - trim * 2) / 10000, 2)} m². Sobra total: {fmt(result.unusedArea / 10000, 2)} m².</span></div>
              <div className="plans-list">{result.sheets.map((sheet, index) => <BoardPlan key={index} sheet={sheet} index={index} boardWidth={boardWidth} boardHeight={boardHeight} trim={trim} utilizationTarget={normalizedTarget} />)}</div>
              <details className="method-note"><summary>Critérios e observações do plano</summary><p>A busca em feixe multi-heurística testa cada orientação permitida, os dois sentidos do primeiro corte e os quatro cantos de cada sobra retangular. A prioridade é: menos chapas, maior preenchimento das primeiras chapas, menos operações, menor linha de corte, sobras maiores e menos fragmentação. A taxa do lote é calculada pela área real das peças dividida pela área total das chapas compradas; mudar apenas a posição não altera essa taxa quando a quantidade mínima de chapas já foi atingida. A espessura da serra, o refilo e a trava de rotação são respeitados, e uma validação independente confere quantidades, limites, dimensões, rotações e sobreposições.</p></details>
            </>
          )}
        </section>
      </section>
    </main>
  );
}
