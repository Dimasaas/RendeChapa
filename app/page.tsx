"use client";

import { useMemo, useState } from "react";

type PieceRow = {
  id: number;
  name: string;
  width: number;
  height: number;
  qty: number;
  color: string;
};

type ExpandedPiece = PieceRow & { instance: number; code: string };
type FreeRect = { x: number; y: number; w: number; h: number };
type Placement = ExpandedPiece & {
  x: number;
  y: number;
  placedWidth: number;
  placedHeight: number;
  rotated: boolean;
};
type PackedSheet = { placements: Placement[]; free: FreeRect[] };
type OptimizationResult = {
  sheets: PackedSheet[];
  totalPieces: number;
  totalArea: number;
  sheetArea: number;
  lowerBound: number;
  efficiency: number;
  unusedArea: number;
};

const PALETTE = ["#f0b35f", "#75b6a5", "#7f9ccf", "#ce877d", "#9e8ac8", "#a8b76d"];

const DEFAULT_PIECES: PieceRow[] = [
  { id: 1, name: "Peça 35 × 70", width: 35, height: 70, qty: 4, color: PALETTE[0] },
  { id: 2, name: "Peça 70 × 65", width: 70, height: 65, qty: 7, color: PALETTE[1] },
  { id: 3, name: "Peça 100 × 45", width: 100, height: 45, qty: 6, color: PALETTE[2] },
];

const fmt = (value: number, digits = 1) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(value);

function expandPieces(rows: PieceRow[]): ExpandedPiece[] {
  return rows.flatMap((row) =>
    Array.from({ length: Math.max(0, Math.floor(row.qty)) }, (_, index) => ({
      ...row,
      instance: index + 1,
      code: `${String.fromCharCode(64 + ((row.id - 1) % 26) + 1)}${index + 1}`,
    })),
  );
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

function packOrder(
  ordered: ExpandedPiece[],
  boardWidth: number,
  boardHeight: number,
  kerf: number,
  allowRotation: boolean,
  splitRule: number,
): PackedSheet[] {
  const sheets: PackedSheet[] = [];

  for (const piece of ordered) {
    let best:
      | {
          sheetIndex: number;
          rectIndex: number;
          width: number;
          height: number;
          rotated: boolean;
          score: number;
        }
      | undefined;

    const consider = (sheetIndex: number, rectIndex: number, rect: FreeRect) => {
      const orientations = [{ w: piece.width, h: piece.height, rotated: false }];
      if (allowRotation && piece.width !== piece.height) {
        orientations.push({ w: piece.height, h: piece.width, rotated: true });
      }
      for (const orientation of orientations) {
        if (orientation.w <= rect.w + 0.0001 && orientation.h <= rect.h + 0.0001) {
          const dw = rect.w - orientation.w;
          const dh = rect.h - orientation.h;
          const score = sheetIndex * 1e9 + (rect.w * rect.h - orientation.w * orientation.h) * 100 + Math.min(dw, dh) * 10 + Math.max(dw, dh);
          if (!best || score < best.score) {
            best = { sheetIndex, rectIndex, width: orientation.w, height: orientation.h, rotated: orientation.rotated, score };
          }
        }
      }
    };

    sheets.forEach((sheet, sheetIndex) =>
      sheet.free.forEach((rect, rectIndex) => consider(sheetIndex, rectIndex, rect)),
    );

    if (!best) {
      const sheetIndex = sheets.length;
      sheets.push({ placements: [], free: [{ x: 0, y: 0, w: boardWidth, h: boardHeight }] });
      consider(sheetIndex, 0, sheets[sheetIndex].free[0]);
    }

    if (!best) continue;

    const sheet = sheets[best.sheetIndex];
    const rect = sheet.free.splice(best.rectIndex, 1)[0];
    const placedWidth = best.width;
    const placedHeight = best.height;
    sheet.placements.push({
      ...piece,
      x: rect.x,
      y: rect.y,
      placedWidth,
      placedHeight,
      rotated: best.rotated,
    });

    const rightWidth = rect.w - placedWidth - kerf;
    const bottomHeight = rect.h - placedHeight - kerf;
    const preferVertical =
      splitRule === 0
        ? rightWidth > bottomHeight
        : splitRule === 1
          ? rightWidth <= bottomHeight
          : splitRule === 2;

    const newRects: FreeRect[] = preferVertical
      ? [
          { x: rect.x + placedWidth + kerf, y: rect.y, w: rightWidth, h: rect.h },
          { x: rect.x, y: rect.y + placedHeight + kerf, w: placedWidth, h: bottomHeight },
        ]
      : [
          { x: rect.x, y: rect.y + placedHeight + kerf, w: rect.w, h: bottomHeight },
          { x: rect.x + placedWidth + kerf, y: rect.y, w: rightWidth, h: placedHeight },
        ];

    sheet.free.push(...newRects.filter((item) => item.w > 0.01 && item.h > 0.01));
  }

  return sheets;
}

function optimize(rows: PieceRow[], boardWidth: number, boardHeight: number, kerf: number, allowRotation: boolean): OptimizationResult {
  const pieces = expandPieces(rows);
  const sortedOrders = [
    [...pieces].sort((a, b) => b.width * b.height - a.width * a.height),
    [...pieces].sort((a, b) => Math.max(b.width, b.height) - Math.max(a.width, a.height)),
    [...pieces].sort((a, b) => b.height - a.height || b.width - a.width),
    [...pieces].sort((a, b) => b.width - a.width || b.height - a.height),
    [...pieces].sort((a, b) => b.width + b.height - (a.width + a.height)),
    ...Array.from({ length: 10 }, (_, index) => seededShuffle(pieces, index + 17)),
  ];

  let bestSheets: PackedSheet[] | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const order of sortedOrders) {
    for (let splitRule = 0; splitRule < 4; splitRule += 1) {
      const sheets = packOrder(order, boardWidth, boardHeight, kerf, allowRotation, splitRule);
      const freeArea = sheets.reduce((sum, sheet) => sum + sheet.free.reduce((acc, rect) => acc + rect.w * rect.h, 0), 0);
      const largestOffcut = Math.max(0, ...sheets.flatMap((sheet) => sheet.free.map((rect) => rect.w * rect.h)));
      const score = sheets.length * 1e12 - freeArea * 100 - largestOffcut;
      if (score < bestScore) {
        bestScore = score;
        bestSheets = sheets;
      }
    }
  }

  const totalArea = pieces.reduce((sum, piece) => sum + piece.width * piece.height, 0);
  const sheetArea = boardWidth * boardHeight;
  const sheets = bestSheets ?? [];
  const usedSheetArea = sheetArea * sheets.length;
  return {
    sheets,
    totalPieces: pieces.length,
    totalArea,
    sheetArea,
    lowerBound: sheetArea > 0 ? Math.ceil(totalArea / sheetArea) : 0,
    efficiency: usedSheetArea > 0 ? (totalArea / usedSheetArea) * 100 : 0,
    unusedArea: Math.max(0, usedSheetArea - totalArea),
  };
}

function BoardPlan({ sheet, index, boardWidth, boardHeight }: { sheet: PackedSheet; index: number; boardWidth: number; boardHeight: number }) {
  const breakdown = useMemo(() => {
    const map = new Map<string, number>();
    sheet.placements.forEach((piece) => map.set(piece.name, (map.get(piece.name) ?? 0) + 1));
    return Array.from(map.entries());
  }, [sheet]);

  return (
    <article className="plan-card">
      <div className="plan-card-head">
        <div>
          <span className="eyebrow">PLANO {String(index + 1).padStart(2, "0")}</span>
          <h3>Chapa {index + 1}</h3>
        </div>
        <span className="piece-count">{sheet.placements.length} peças</span>
      </div>
      <div className="board-frame">
        <div className="board-top-dimension">{fmt(boardWidth)} cm</div>
        <div className="board-side-dimension">{fmt(boardHeight)} cm</div>
        <div className="board" style={{ aspectRatio: `${boardWidth} / ${boardHeight}` }}>
          {sheet.placements.map((piece) => (
            <div
              className="placed-piece"
              key={`${piece.id}-${piece.instance}`}
              title={`${piece.name}: ${fmt(piece.width)} × ${fmt(piece.height)} cm${piece.rotated ? " (girada)" : ""}`}
              style={{
                left: `${(piece.x / boardWidth) * 100}%`,
                top: `${(piece.y / boardHeight) * 100}%`,
                width: `${(piece.placedWidth / boardWidth) * 100}%`,
                height: `${(piece.placedHeight / boardHeight) * 100}%`,
                backgroundColor: piece.color,
              }}
            >
              <b>{piece.code}</b>
              <span>{fmt(piece.width, 0)} × {fmt(piece.height, 0)}</span>
              {piece.rotated && <small>↻</small>}
            </div>
          ))}
        </div>
      </div>
      <div className="sheet-breakdown">
        {breakdown.map(([name, count]) => (
          <span key={name}><b>{count}×</b> {name.replace("Peça ", "")}</span>
        ))}
      </div>
    </article>
  );
}

export default function Home() {
  const [boardWidth, setBoardWidth] = useState(275);
  const [boardHeight, setBoardHeight] = useState(185);
  const [kerf, setKerf] = useState(0.3);
  const [allowRotation, setAllowRotation] = useState(true);
  const [rows, setRows] = useState<PieceRow[]>(DEFAULT_PIECES);
  const [result, setResult] = useState(() => optimize(DEFAULT_PIECES, 275, 185, 0.3, true));
  const [error, setError] = useState("");

  const totalRequested = rows.reduce((sum, row) => sum + Math.max(0, Math.floor(row.qty || 0)), 0);

  const updateRow = (id: number, field: keyof PieceRow, value: string | number) => {
    setRows((current) => current.map((row) => (row.id === id ? { ...row, [field]: value } : row)));
  };

  const addRow = () => {
    const id = Math.max(0, ...rows.map((row) => row.id)) + 1;
    setRows((current) => [...current, { id, name: `Peça ${id}`, width: 40, height: 40, qty: 1, color: PALETTE[(id - 1) % PALETTE.length] }]);
  };

  const calculate = () => {
    setError("");
    if (boardWidth <= 0 || boardHeight <= 0 || kerf < 0) {
      setError("Confira as medidas da chapa e a espessura da serra.");
      return;
    }
    const validRows = rows.filter((row) => row.qty > 0 && row.width > 0 && row.height > 0);
    if (!validRows.length) {
      setError("Adicione pelo menos uma peça com medidas e quantidade válidas.");
      return;
    }
    const invalid = validRows.find((row) => {
      const normal = row.width <= boardWidth && row.height <= boardHeight;
      const rotated = allowRotation && row.height <= boardWidth && row.width <= boardHeight;
      return !normal && !rotated;
    });
    if (invalid) {
      setError(`${invalid.name} não cabe na chapa com as configurações atuais.`);
      return;
    }
    setResult(optimize(validRows, boardWidth, boardHeight, kerf, allowRotation));
    window.setTimeout(() => document.getElementById("resultado")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  return (
    <main>
      <header className="app-header">
        <div className="brand-mark">PC</div>
        <div>
          <h1>Plano de Corte</h1>
          <p>Otimizador de chapas para marcenaria</p>
        </div>
        <span className="status"><i /> Pronto para calcular</span>
      </header>

      <section className="workspace">
        <aside className="setup-panel">
          <div className="section-heading">
            <span className="step">01</span>
            <div><h2>Configure o corte</h2><p>Medidas em centímetros</p></div>
          </div>

          <div className="field-group">
            <label>Tamanho da chapa</label>
            <div className="dimension-row">
              <div><span>Comprimento</span><div className="unit-input"><input aria-label="Comprimento da chapa" type="number" min="1" step="0.1" value={boardWidth} onChange={(e) => setBoardWidth(Number(e.target.value))} /><em>cm</em></div></div>
              <b>×</b>
              <div><span>Largura</span><div className="unit-input"><input aria-label="Largura da chapa" type="number" min="1" step="0.1" value={boardHeight} onChange={(e) => setBoardHeight(Number(e.target.value))} /><em>cm</em></div></div>
            </div>
          </div>

          <div className="field-group compact-options">
            <div>
              <label htmlFor="kerf">Espessura da serra</label>
              <div className="unit-input"><input id="kerf" type="number" min="0" step="0.1" value={kerf} onChange={(e) => setKerf(Number(e.target.value))} /><em>cm</em></div>
            </div>
            <label className="switch-row">
              <span><b>Permitir rotação</b><small>Girar peças em 90°</small></span>
              <input type="checkbox" checked={allowRotation} onChange={(e) => setAllowRotation(e.target.checked)} />
            </label>
          </div>

          <div className="parts-heading">
            <div><label>Lista de peças</label><span>{totalRequested} peças</span></div>
            <button className="add-button" type="button" onClick={addRow}>+ Adicionar</button>
          </div>

          <div className="parts-list">
            {rows.map((row, index) => (
              <div className="part-row" key={row.id}>
                <div className="part-index" style={{ background: row.color }}>{String(index + 1).padStart(2, "0")}</div>
                <input className="name-input" aria-label={`Nome da peça ${index + 1}`} value={row.name} onChange={(e) => updateRow(row.id, "name", e.target.value)} />
                <div className="mini-field"><span>C</span><input aria-label={`Comprimento de ${row.name}`} type="number" min="0.1" step="0.1" value={row.width} onChange={(e) => updateRow(row.id, "width", Number(e.target.value))} /></div>
                <div className="mini-field"><span>L</span><input aria-label={`Largura de ${row.name}`} type="number" min="0.1" step="0.1" value={row.height} onChange={(e) => updateRow(row.id, "height", Number(e.target.value))} /></div>
                <div className="mini-field qty"><span>Qtd.</span><input aria-label={`Quantidade de ${row.name}`} type="number" min="1" step="1" value={row.qty} onChange={(e) => updateRow(row.id, "qty", Number(e.target.value))} /></div>
                <button className="remove-button" type="button" aria-label={`Remover ${row.name}`} onClick={() => setRows((current) => current.filter((item) => item.id !== row.id))}>×</button>
              </div>
            ))}
          </div>

          {error && <p className="error-message" role="alert">{error}</p>}
          <button className="calculate-button" type="button" onClick={calculate}>
            <span>Calcular melhor plano</span><b>→</b>
          </button>
          <p className="calculation-note">O cálculo compara diferentes encaixes em corte guilhotinado e prioriza menos chapas.</p>
        </aside>

        <section className="results-panel" id="resultado">
          <div className="results-heading">
            <div className="section-heading">
              <span className="step dark">02</span>
              <div><h2>Plano recomendado</h2><p>{result.sheets.length === result.lowerBound ? "Menor quantidade possível de chapas atingida" : "Melhor arranjo encontrado para esta lista"}</p></div>
            </div>
            <button className="print-button" type="button" onClick={() => window.print()}>Imprimir plano</button>
          </div>

          <div className="summary-grid">
            <div className="summary-card primary"><span>Chapas necessárias</span><strong>{result.sheets.length}</strong><small>{fmt(boardWidth)} × {fmt(boardHeight)} cm</small></div>
            <div className="summary-card"><span>Total de peças</span><strong>{result.totalPieces}</strong><small>todas posicionadas</small></div>
            <div className="summary-card"><span>Aproveitamento</span><strong>{fmt(result.efficiency)}%</strong><div className="progress"><i style={{ width: `${Math.min(100, result.efficiency)}%` }} /></div></div>
            <div className="summary-card"><span>Sobra total</span><strong>{fmt(result.unusedArea / 10000, 2)} m²</strong><small>inclui a perda da serra</small></div>
          </div>

          <div className="result-callout">
            <b>{result.sheets.length === result.lowerBound ? "✓ Ótimo por quantidade" : "Plano otimizado"}</b>
            <span>A área das peças exige no mínimo {result.lowerBound} {result.lowerBound === 1 ? "chapa" : "chapas"}; o plano usa {result.sheets.length}.</span>
          </div>

          <div className="plans-list">
            {result.sheets.map((sheet, index) => <BoardPlan key={index} sheet={sheet} index={index} boardWidth={boardWidth} boardHeight={boardHeight} />)}
          </div>

          <details className="method-note">
            <summary>Como este plano foi calculado</summary>
            <p>O sistema expande as quantidades, testa várias ordens e orientações e encaixa cada retângulo em regiões que continuam possíveis de cortar de uma borda à outra. A espessura da serra é reservada entre peças. A prioridade é usar menos chapas e preservar sobras maiores e reutilizáveis.</p>
          </details>
        </section>
      </section>
    </main>
  );
}
