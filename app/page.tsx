"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type RotationMode = "free" | "locked";
type PieceRow = {
  id: number;
  name: string;
  width: number;
  height: number;
  qty: number;
  color: string;
  rotation: RotationMode;
};
type ExpandedPiece = PieceRow & { instance: number; code: string };
type FreeRect = { x: number; y: number; w: number; h: number };
type Placement = ExpandedPiece & { x: number; y: number; placedWidth: number; placedHeight: number; rotated: boolean };
type PackedSheet = { placements: Placement[]; free: FreeRect[]; cutCount: number; cutLength: number };
type OptimizationResult = {
  sheets: PackedSheet[];
  totalPieces: number;
  totalArea: number;
  sheetArea: number;
  usableSheetArea: number;
  lowerBound: number;
  efficiency: number;
  unusedArea: number;
  totalCutCount: number;
  totalCutLength: number;
};
type ProjectSnapshot = {
  projectName: string;
  clientName: string;
  material: string;
  boardWidth: number;
  boardHeight: number;
  kerf: number;
  trim: number;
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

function expandPieces(rows: PieceRow[]): ExpandedPiece[] {
  return rows.flatMap((row) => Array.from({ length: Math.max(0, Math.floor(row.qty)) }, (_, index) => ({
    ...row,
    instance: index + 1,
    code: `${String.fromCharCode(64 + ((row.id - 1) % 26) + 1)}${index + 1}`,
  })));
}

function seededShuffle(items: ExpandedPiece[], seed: number) {
  const output = [...items];
  let value = seed;
  const random = () => {
    value = (value * 9301 + 49297) % 233280;
    return value / 233280;
  };
  for (let i = output.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [output[i], output[j]] = [output[j], output[i]];
  }
  return output;
}

function packOrder(ordered: ExpandedPiece[], boardWidth: number, boardHeight: number, kerf: number, splitRule: number, orientationRule: number): PackedSheet[] {
  const sheets: PackedSheet[] = [];
  const remaining = [...ordered];

  while (remaining.length > 0) {
    const sheet: PackedSheet = { placements: [], free: [{ x: 0, y: 0, w: boardWidth, h: boardHeight }], cutCount: 0, cutLength: 0 };

    while (true) {
      let best: { pieceIndex: number; rectIndex: number; width: number; height: number; rotated: boolean; score: number } | undefined;

      remaining.forEach((piece, pieceIndex) => {
        sheet.free.forEach((rect, rectIndex) => {
          const orientations = [{ w: piece.width, h: piece.height, rotated: false }];
          if (piece.rotation === "free" && piece.width !== piece.height) orientations.push({ w: piece.height, h: piece.width, rotated: true });
          orientations.forEach((orientation) => {
            if (orientation.w <= rect.w + 0.0001 && orientation.h <= rect.h + 0.0001) {
              const dw = rect.w - orientation.w;
              const dh = rect.h - orientation.h;
              const orientationBias =
                orientationRule === 1 ? (orientation.rotated ? -5000 : 0)
                : orientationRule === 2 ? (orientation.w >= orientation.h ? -5000 : 0)
                : orientationRule === 3 ? (orientation.h > orientation.w ? -5000 : 0)
                : orientationRule === 4 ? ((rect.w >= rect.h) === (orientation.w >= orientation.h) ? -5000 : 0)
                : orientationRule === 5 ? orientation.h * 20
                : orientationRule >= 6 ? (orientation.rotated === (((piece.id * 31 + piece.instance * 17 + orientationRule * 13) % 11) < 5) ? -5000 : 0)
                : 0;
              const score = (rect.w * rect.h - orientation.w * orientation.h) * 100 + Math.min(dw, dh) * 10 + Math.max(dw, dh) + orientationBias + pieceIndex * 0.01;
              if (!best || score < best.score) best = { pieceIndex, rectIndex, width: orientation.w, height: orientation.h, rotated: orientation.rotated, score };
            }
          });
        });
      });

      if (!best) break;
      const piece = remaining.splice(best.pieceIndex, 1)[0];
      const rect = sheet.free.splice(best.rectIndex, 1)[0];
      const placedWidth = best.width;
      const placedHeight = best.height;
      sheet.placements.push({ ...piece, x: rect.x, y: rect.y, placedWidth, placedHeight, rotated: best.rotated });
      const rightWidth = rect.w - placedWidth - kerf;
      const bottomHeight = rect.h - placedHeight - kerf;
      const preferVertical = splitRule === 0 ? rightWidth > bottomHeight : splitRule === 1 ? rightWidth <= bottomHeight : splitRule === 2;

      if (preferVertical) {
        if (rightWidth > 0.01) { sheet.free.push({ x: rect.x + placedWidth + kerf, y: rect.y, w: rightWidth, h: rect.h }); sheet.cutCount += 1; sheet.cutLength += rect.h; }
        if (bottomHeight > 0.01) { sheet.free.push({ x: rect.x, y: rect.y + placedHeight + kerf, w: placedWidth, h: bottomHeight }); sheet.cutCount += 1; sheet.cutLength += placedWidth; }
      } else {
        if (bottomHeight > 0.01) { sheet.free.push({ x: rect.x, y: rect.y + placedHeight + kerf, w: rect.w, h: bottomHeight }); sheet.cutCount += 1; sheet.cutLength += rect.w; }
        if (rightWidth > 0.01) { sheet.free.push({ x: rect.x + placedWidth + kerf, y: rect.y, w: rightWidth, h: placedHeight }); sheet.cutCount += 1; sheet.cutLength += placedHeight; }
      }
    }

    if (sheet.placements.length === 0) break;
    sheets.push(sheet);
  }
  return sheets;
}

function optimize(rows: PieceRow[], boardWidth: number, boardHeight: number, kerf: number, trim: number): OptimizationResult {
  const usableWidth = Math.max(0, boardWidth - trim * 2);
  const usableHeight = Math.max(0, boardHeight - trim * 2);
  const pieces = expandPieces(rows);
  const sortedOrders = [
    [...pieces].sort((a, b) => b.width * b.height - a.width * a.height),
    [...pieces].sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height)),
    [...pieces].sort((a, b) => b.height - a.height || b.width - a.width),
    [...pieces].sort((a, b) => b.width - a.width || b.height - a.height),
    [...pieces].sort((a, b) => b.width + b.height - (a.width + a.height)),
    ...Array.from({ length: 20 }, (_, index) => seededShuffle(pieces, index + 17)),
  ];
  let bestSheets: PackedSheet[] | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  const orientationVariants = pieces.length <= 40 ? 24 : 8;
  for (const order of sortedOrders) {
    for (let splitRule = 0; splitRule < 4; splitRule += 1) {
      for (let orientationRule = 0; orientationRule < orientationVariants; orientationRule += 1) {
        const sheets = packOrder(order, usableWidth, usableHeight, kerf, splitRule, orientationRule);
        const freeArea = sheets.reduce((sum, sheet) => sum + sheet.free.reduce((acc, rect) => acc + rect.w * rect.h, 0), 0);
        const largestOffcut = Math.max(0, ...sheets.flatMap((sheet) => sheet.free.map((rect) => rect.w * rect.h)));
        const cutLength = sheets.reduce((sum, sheet) => sum + sheet.cutLength, 0);
        const frontLoadedArea = sheets.reduce((sum, sheet, index) => {
          const pieceArea = sheet.placements.reduce((area, piece) => area + piece.width * piece.height, 0);
          return sum + pieceArea * Math.pow(0.1, index);
        }, 0);
        const frontLoadedPieces = sheets.reduce((sum, sheet, index) => sum + sheet.placements.length * Math.pow(0.1, index), 0);
        const score = sheets.length * 1e12 - frontLoadedPieces * 1e9 - frontLoadedArea * 1000 + cutLength * 100 - freeArea * 10 - largestOffcut;
        if (score < bestScore) { bestScore = score; bestSheets = sheets; }
      }
    }
  }
  const totalArea = pieces.reduce((sum, piece) => sum + piece.width * piece.height, 0);
  const sheetArea = boardWidth * boardHeight;
  const usableSheetArea = usableWidth * usableHeight;
  const sheets = bestSheets ?? [];
  const trimCutCount = trim > 0 ? sheets.length * 4 : 0;
  const trimCutLength = trim > 0 ? sheets.length * 2 * (boardWidth + boardHeight) : 0;
  const totalCutCount = sheets.reduce((sum, sheet) => sum + sheet.cutCount, 0) + trimCutCount;
  const totalCutLength = sheets.reduce((sum, sheet) => sum + sheet.cutLength, 0) + trimCutLength;
  return {
    sheets,
    totalPieces: pieces.length,
    totalArea,
    sheetArea,
    usableSheetArea,
    lowerBound: usableSheetArea > 0 ? Math.ceil(totalArea / usableSheetArea) : 0,
    efficiency: sheetArea * sheets.length > 0 ? totalArea / (sheetArea * sheets.length) * 100 : 0,
    unusedArea: Math.max(0, sheetArea * sheets.length - totalArea),
    totalCutCount,
    totalCutLength,
  };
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

function BoardPlan({ sheet, index, boardWidth, boardHeight, trim }: { sheet: PackedSheet; index: number; boardWidth: number; boardHeight: number; trim: number }) {
  const breakdown = useMemo(() => {
    const map = new Map<string, number>();
    sheet.placements.forEach((piece) => map.set(piece.name, (map.get(piece.name) ?? 0) + 1));
    return Array.from(map.entries());
  }, [sheet]);
  return (
    <article className="plan-card">
      <div className="plan-card-head">
        <div><span className="eyebrow">PLANO {String(index + 1).padStart(2, "0")}</span><h3>Chapa {index + 1}</h3></div>
        <div className="sheet-metrics"><span>{sheet.placements.length} peças</span><span>{sheet.cutCount + (trim > 0 ? 4 : 0)} cortes</span><span>{fmt((sheet.cutLength + (trim > 0 ? 2 * (boardWidth + boardHeight) : 0)) / 100, 2)} m lineares</span></div>
      </div>
      <div className="board-frame">
        <div className="board-top-dimension">{fmt(boardWidth)} cm</div>
        <div className="board-side-dimension">{fmt(boardHeight)} cm</div>
        <div className="board" style={{ aspectRatio: `${boardWidth} / ${boardHeight}` }}>
          {trim > 0 && <div className="trim-guide" style={{ left: `${trim / boardWidth * 100}%`, top: `${trim / boardHeight * 100}%`, right: `${trim / boardWidth * 100}%`, bottom: `${trim / boardHeight * 100}%` }} />}
          {sheet.placements.map((piece) => (
            <div
              className="placed-piece"
              key={`${piece.id}-${piece.instance}`}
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
  const [sheetPrice, setSheetPrice] = useState(240);
  const [cutPrice, setCutPrice] = useState(2.5);
  const [rows, setRows] = useState<PieceRow[]>(DEFAULT_PIECES);
  const [result, setResult] = useState(() => optimize(DEFAULT_PIECES, 275, 185, 0.3, 0));
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    try { setSavedProjects(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]")); } catch { setSavedProjects([]); }
  }, []);

  const totalRequested = rows.reduce((sum, row) => sum + Math.max(0, Math.floor(row.qty || 0)), 0);
  const materialCost = result.sheets.length * Math.max(0, sheetPrice);
  const cuttingCost = result.totalCutLength / 100 * Math.max(0, cutPrice);
  const estimatedCost = materialCost + cuttingCost;

  const flash = (message: string) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2600);
  };
  const snapshot = (): ProjectSnapshot => ({ projectName, clientName, material, boardWidth, boardHeight, kerf, trim, sheetPrice, cutPrice, rows });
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

  const loadProject = (id: string) => {
    const project = savedProjects.find((item) => item.id === id);
    if (!project) return;
    const data = project.data;
    setProjectName(data.projectName); setClientName(data.clientName); setMaterial(data.material);
    setBoardWidth(data.boardWidth); setBoardHeight(data.boardHeight); setKerf(data.kerf); setTrim(data.trim ?? 0);
    setSheetPrice(data.sheetPrice ?? 0); setCutPrice(data.cutPrice ?? 0);
    setRows(data.rows.map((row, index) => ({ ...row, rotation: row.rotation ?? "free", color: row.color ?? PALETTE[index % PALETTE.length] })));
    setResult(optimize(data.rows, data.boardWidth, data.boardHeight, data.kerf, data.trim ?? 0));
    setActiveProjectId(id); flash("Projeto carregado.");
  };

  const calculate = () => {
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
    setResult(optimize(validRows, boardWidth, boardHeight, kerf, trim));
    window.setTimeout(() => document.getElementById("resultado")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const exportParts = () => {
    const content = ["nome;comprimento_cm;largura_cm;quantidade;rotacao", ...rows.map((row) => `"${row.name.replace(/"/g, '""')}";${row.width};${row.height};${row.qty};${row.rotation === "free" ? "livre" : "fixa"}`)].join("\n");
    downloadText(`${projectName.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}-pecas.csv`, content);
  };
  const exportProduction = () => {
    const lines = ["chapa;codigo;peca;comprimento_cm;largura_cm;girada"];
    result.sheets.forEach((sheet, sheetIndex) => sheet.placements.forEach((piece) => lines.push(`${sheetIndex + 1};${piece.code};"${piece.name.replace(/"/g, '""')}";${piece.width};${piece.height};${piece.rotated ? "sim" : "nao"}`)));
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
          <button className="calculate-button" type="button" onClick={calculate}><span>Otimizar plano de corte</span><b>→</b></button>
          <p className="calculation-note">O sistema completa cada chapa com todas as peças que couberem antes de abrir a próxima.</p>
        </aside>

        <section className="results-panel" id="resultado">
          <div className="print-title"><h1>{projectName}</h1><p>{clientName || "Sem cliente informado"} · {material} · {new Date().toLocaleDateString("pt-BR")}</p></div>
          <div className="results-heading">
            <div className="section-heading"><span className="step dark">02</span><div><h2>Plano de produção</h2><p>{result.sheets.length === result.lowerBound ? "Menor quantidade possível de chapas atingida" : "Melhor arranjo encontrado para esta lista"}</p></div></div>
            <div className="result-actions"><button className="print-button" type="button" onClick={exportProduction}>CSV de produção</button><button className="print-button strong" type="button" onClick={() => window.print()}>Imprimir / PDF</button></div>
          </div>
          <div className="summary-grid pro-summary">
            <div className="summary-card primary"><span>Chapas necessárias</span><strong>{result.sheets.length}</strong><small>{fmt(boardWidth)} × {fmt(boardHeight)} cm · {material}</small></div>
            <div className="summary-card"><span>Total de peças</span><strong>{result.totalPieces}</strong><small>todas posicionadas</small></div>
            <div className="summary-card"><span>Aproveitamento</span><strong>{fmt(result.efficiency)}%</strong><div className="progress"><i style={{ width: `${Math.min(100, result.efficiency)}%` }} /></div></div>
            <div className="summary-card"><span>Operação de corte</span><strong>{result.totalCutCount}</strong><small>{fmt(result.totalCutLength / 100, 2)} metros lineares</small></div>
            <div className="summary-card cost"><span>Custo estimado</span><strong>{money(estimatedCost)}</strong><small>{money(materialCost)} material + {money(cuttingCost)} corte</small></div>
          </div>
          <div className="result-callout"><b>{result.sheets.length === result.lowerBound ? "✓ Ótimo por quantidade" : "Plano otimizado"}</b><span>Área útil por chapa: {fmt((boardWidth - trim * 2) * (boardHeight - trim * 2) / 10000, 2)} m². Sobra total: {fmt(result.unusedArea / 10000, 2)} m².</span></div>
          <div className="plans-list">{result.sheets.map((sheet, index) => <BoardPlan key={index} sheet={sheet} index={index} boardWidth={boardWidth} boardHeight={boardHeight} trim={trim} />)}</div>
          <details className="method-note"><summary>Critérios e observações do plano</summary><p>O cálculo respeita o refilo, a espessura da serra e a orientação individual de cada peça. Ele completa a chapa atual com todas as peças restantes que couberem antes de abrir outra, testando diferentes ordens e cortes guilhotinados. Entre planos equivalentes, prioriza menor linha total de corte e sobras retangulares maiores. Os custos são estimativas configuráveis e devem ser conferidos antes do orçamento final.</p></details>
        </section>
      </section>
    </main>
  );
}
