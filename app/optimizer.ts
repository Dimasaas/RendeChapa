export type RotationMode = "free" | "locked";

export type PieceRow = {
  id: number;
  name: string;
  width: number;
  height: number;
  qty: number;
  color: string;
  rotation: RotationMode;
};

export type FreeRect = { x: number; y: number; w: number; h: number };

export type Placement = PieceRow & {
  instance: number;
  code: string;
  x: number;
  y: number;
  placedWidth: number;
  placedHeight: number;
  rotated: boolean;
};

export type PackedSheet = {
  placements: Placement[];
  free: FreeRect[];
  cutCount: number;
  cutLength: number;
};

export type OptimizationResult = {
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
  solver: {
    method: string;
    exploredStates: number;
    valid: boolean;
    optimalSheetCount: boolean;
  };
};

type IRect = { x: number; y: number; w: number; h: number; path: string };
type IPiece = PieceRow & { uid: string; instance: number; code: string; w: number; h: number };
type IPlacement = IPiece & { x: number; y: number; pw: number; ph: number; rotated: boolean };
type CutOperation = { axis: "vertical" | "horizontal"; length: number; path: string };
type ISheet = { placements: IPlacement[]; free: IRect[]; cuts: CutOperation[]; usedArea: number };
type SearchState = { sheets: ISheet[]; remaining: IPiece[]; remainingArea: number };
type Corner = "tl" | "tr" | "bl" | "br";
type CutAxis = "vertical" | "horizontal";

type Candidate = {
  pieceIndex: number;
  rectIndex: number;
  pw: number;
  ph: number;
  rotated: boolean;
  px: number;
  py: number;
  children: IRect[];
  cuts: CutOperation[];
  waste: number;
  shortSide: number;
  largestChild: number;
};

const SCALE = 100; // 1 cm = 100 unidades; precisão interna de 0,1 mm.
const EPS = 0;
const CORNERS: Corner[] = ["tl", "tr", "bl", "br"];
const AXES: CutAxis[] = ["vertical", "horizontal"];

const toUnit = (value: number) => Math.max(0, Math.round(value * SCALE));
const fromUnit = (value: number) => value / SCALE;
const areaOf = (piece: IPiece) => piece.w * piece.h;
const rectArea = (rect: IRect) => rect.w * rect.h;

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

function expandPieces(rows: PieceRow[]): IPiece[] {
  return rows.flatMap((row, rowIndex) =>
    Array.from({ length: Math.max(0, Math.floor(row.qty)) }, (_, index) => ({
      ...row,
      uid: `${rowIndex}:${row.id}:${index}`,
      instance: index + 1,
      code: `${alphaLabel(rowIndex + 1)}${index + 1}`,
      w: toUnit(row.width),
      h: toUnit(row.height),
    })),
  );
}

function orientations(piece: IPiece) {
  const result = [{ w: piece.w, h: piece.h, rotated: false }];
  if (piece.rotation === "free" && piece.w !== piece.h) result.push({ w: piece.h, h: piece.w, rotated: true });
  return result;
}

function axisFits(size: number, space: number) {
  return size <= space + EPS;
}

function fits(pieceWidth: number, pieceHeight: number, rect: IRect) {
  return axisFits(pieceWidth, rect.w) && axisFits(pieceHeight, rect.h);
}

function splitLeaf(rect: IRect, pw: number, ph: number, kerf: number, corner: Corner, firstCut: CutAxis) {
  const gapX = rect.w - pw;
  const gapY = rect.h - ph;
  const remW = gapX > kerf ? gapX - kerf : 0;
  const remH = gapY > kerf ? gapY - kerf : 0;
  const px = corner.endsWith("r") ? rect.x + rect.w - pw : rect.x;
  const py = corner.startsWith("b") ? rect.y + rect.h - ph : rect.y;
  const children: IRect[] = [];
  const cuts: CutOperation[] = [];
  const add = (x: number, y: number, w: number, h: number, suffix: string) => {
    if (w > 0 && h > 0) children.push({ x, y, w, h, path: `${rect.path}.${suffix}` });
  };

  if (firstCut === "vertical") {
    if (gapX > 0) cuts.push({ axis: "vertical", length: rect.h, path: rect.path });
    if (gapY > 0) cuts.push({ axis: "horizontal", length: pw, path: `${rect.path}.piece-strip` });
    if (corner === "tl") {
      add(rect.x + pw + kerf, rect.y, remW, rect.h, "right");
      add(rect.x, rect.y + ph + kerf, pw, remH, "bottom");
    } else if (corner === "tr") {
      add(rect.x, rect.y, remW, rect.h, "left");
      add(px, rect.y + ph + kerf, pw, remH, "bottom");
    } else if (corner === "bl") {
      add(rect.x + pw + kerf, rect.y, remW, rect.h, "right");
      add(rect.x, rect.y, pw, remH, "top");
    } else {
      add(rect.x, rect.y, remW, rect.h, "left");
      add(px, rect.y, pw, remH, "top");
    }
  } else {
    if (gapY > 0) cuts.push({ axis: "horizontal", length: rect.w, path: rect.path });
    if (gapX > 0) cuts.push({ axis: "vertical", length: ph, path: `${rect.path}.piece-strip` });
    if (corner === "tl") {
      add(rect.x, rect.y + ph + kerf, rect.w, remH, "bottom");
      add(rect.x + pw + kerf, rect.y, remW, ph, "right");
    } else if (corner === "tr") {
      add(rect.x, rect.y + ph + kerf, rect.w, remH, "bottom");
      add(rect.x, rect.y, remW, ph, "left");
    } else if (corner === "bl") {
      add(rect.x, rect.y, rect.w, remH, "top");
      add(rect.x + pw + kerf, py, remW, ph, "right");
    } else {
      add(rect.x, rect.y, rect.w, remH, "top");
      add(rect.x, py, remW, ph, "left");
    }
  }

  return { px, py, children, cuts };
}

function candidateKey(candidate: Candidate) {
  const children = candidate.children
    .map((rect) => `${rect.x},${rect.y},${rect.w},${rect.h}`)
    .sort()
    .join("|");
  return `${candidate.pieceIndex}:${candidate.rectIndex}:${candidate.px}:${candidate.py}:${candidate.pw}:${candidate.ph}:${children}`;
}

function enumerateCandidates(state: SearchState, kerf: number, limit: number) {
  const sheet = state.sheets[state.sheets.length - 1];
  const candidates: Candidate[] = [];
  const usedTypes = new Set<string>();

  state.remaining.forEach((piece, pieceIndex) => {
    const typeKey = `${piece.id}:${piece.w}:${piece.h}:${piece.rotation}`;
    if (usedTypes.has(typeKey)) return;
    usedTypes.add(typeKey);
    sheet.free.forEach((rect, rectIndex) => {
      orientations(piece).forEach((orientation) => {
        if (!fits(orientation.w, orientation.h, rect)) return;
        CORNERS.forEach((corner) => {
          AXES.forEach((axis) => {
            const split = splitLeaf(rect, orientation.w, orientation.h, kerf, corner, axis);
            const childAreas = split.children.map(rectArea);
            candidates.push({
              pieceIndex,
              rectIndex,
              pw: orientation.w,
              ph: orientation.h,
              rotated: orientation.rotated,
              px: split.px,
              py: split.py,
              children: split.children,
              cuts: split.cuts,
              waste: rectArea(rect) - orientation.w * orientation.h,
              shortSide: Math.min(rect.w - orientation.w, rect.h - orientation.h),
              largestChild: Math.max(0, ...childAreas),
            });
          });
        });
      });
    });
  });

  const unique = new Map<string, Candidate>();
  candidates.forEach((candidate) => unique.set(candidateKey(candidate), candidate));
  const pool = Array.from(unique.values());
  const profiles = [
    (a: Candidate, b: Candidate) => a.waste - b.waste || a.shortSide - b.shortSide,
    (a: Candidate, b: Candidate) => a.shortSide - b.shortSide || a.waste - b.waste,
    (a: Candidate, b: Candidate) => b.largestChild - a.largestChild || a.waste - b.waste,
    (a: Candidate, b: Candidate) => a.cuts.length - b.cuts.length || a.cuts.reduce((s, cut) => s + cut.length, 0) - b.cuts.reduce((s, cut) => s + cut.length, 0),
    (a: Candidate, b: Candidate) => b.pw * b.ph - a.pw * a.ph || a.waste - b.waste,
  ];
  const selected: Candidate[] = [];
  const selectedKeys = new Set<string>();
  const sortedProfiles = profiles.map((profile) => [...pool].sort(profile));
  for (let rank = 0; selected.length < limit; rank += 1) {
    let added = false;
    for (const sorted of sortedProfiles) {
      const candidate = sorted[rank];
      if (!candidate) continue;
      const key = candidateKey(candidate);
      if (!selectedKeys.has(key)) {
        selected.push(candidate);
        selectedKeys.add(key);
        added = true;
        if (selected.length >= limit) break;
      }
    }
    if (!added && sortedProfiles.every((sorted) => rank >= sorted.length)) break;
  }
  return selected;
}

function blankSheet(width: number, height: number, index: number): ISheet {
  return { placements: [], free: [{ x: 0, y: 0, w: width, h: height, path: `sheet-${index}` }], cuts: [], usedArea: 0 };
}

function applyCandidate(state: SearchState, candidate: Candidate): SearchState {
  const sheetIndex = state.sheets.length - 1;
  const sheet = state.sheets[sheetIndex];
  const piece = state.remaining[candidate.pieceIndex];
  const nextSheet: ISheet = {
    placements: [...sheet.placements, { ...piece, x: candidate.px, y: candidate.py, pw: candidate.pw, ph: candidate.ph, rotated: candidate.rotated }],
    free: [...sheet.free.filter((_, index) => index !== candidate.rectIndex), ...candidate.children],
    cuts: [...sheet.cuts, ...candidate.cuts],
    usedArea: sheet.usedArea + areaOf(piece),
  };
  return {
    sheets: [...state.sheets.slice(0, sheetIndex), nextSheet],
    remaining: state.remaining.filter((_, index) => index !== candidate.pieceIndex),
    remainingArea: state.remainingArea - areaOf(piece),
  };
}

function currentFreeArea(state: SearchState) {
  return state.sheets[state.sheets.length - 1].free.reduce((sum, rect) => sum + rectArea(rect), 0);
}

function estimatedSheetCount(state: SearchState, usableArea: number) {
  const spaceAfterCurrent = Math.max(0, state.remainingArea - currentFreeArea(state));
  return state.sheets.length + Math.ceil(spaceAfterCurrent / usableArea);
}

function compareAreaVectors(a: ISheet[], b: ISheet[]) {
  const length = Math.max(a.length, b.length);
  for (let index = 0; index < length; index += 1) {
    const difference = (b[index]?.usedArea ?? 0) - (a[index]?.usedArea ?? 0);
    if (difference !== 0) return difference;
  }
  return 0;
}

function stateCutLength(state: SearchState) {
  return state.sheets.reduce((sum, sheet) => sum + sheet.cuts.reduce((cutSum, cut) => cutSum + cut.length, 0), 0);
}

function stateCutCount(state: SearchState) {
  return state.sheets.reduce((sum, sheet) => sum + sheet.cuts.length, 0);
}

function compareStates(a: SearchState, b: SearchState, usableArea: number) {
  const estimateDifference = estimatedSheetCount(a, usableArea) - estimatedSheetCount(b, usableArea);
  if (estimateDifference !== 0) return estimateDifference;
  if (a.sheets.length !== b.sheets.length) return a.sheets.length - b.sheets.length;
  const areaDifference = compareAreaVectors(a.sheets, b.sheets);
  if (areaDifference !== 0) return areaDifference;
  const cutCountDifference = stateCutCount(a) - stateCutCount(b);
  if (cutCountDifference !== 0) return cutCountDifference;
  const cutLengthDifference = stateCutLength(a) - stateCutLength(b);
  if (cutLengthDifference !== 0) return cutLengthDifference;
  const aSheet = a.sheets[a.sheets.length - 1];
  const bSheet = b.sheets[b.sheets.length - 1];
  const largestFreeDifference = Math.max(0, ...bSheet.free.map(rectArea)) - Math.max(0, ...aSheet.free.map(rectArea));
  if (largestFreeDifference !== 0) return largestFreeDifference;
  return aSheet.free.length - bSheet.free.length;
}

function stateSignature(state: SearchState) {
  const remaining = new Map<string, number>();
  state.remaining.forEach((piece) => {
    const key = `${piece.id}:${piece.w}:${piece.h}:${piece.rotation}`;
    remaining.set(key, (remaining.get(key) ?? 0) + 1);
  });
  const remainingKey = Array.from(remaining.entries()).sort().map(([key, count]) => `${key}x${count}`).join("|");
  const current = state.sheets[state.sheets.length - 1];
  const freeKey = current.free.map((rect) => `${rect.x},${rect.y},${rect.w},${rect.h}`).sort().join("|");
  const areas = state.sheets.map((sheet) => sheet.usedArea).join(",");
  return `${state.sheets.length}#${areas}#${remainingKey}#${freeKey}`;
}

function selectBeam(states: SearchState[], width: number, usableArea: number) {
  states.sort((a, b) => compareStates(a, b, usableArea));
  const result: SearchState[] = [];
  const signatures = new Set<string>();
  for (const state of states) {
    const signature = stateSignature(state);
    if (signatures.has(signature)) continue;
    signatures.add(signature);
    result.push(state);
    if (result.length >= width) break;
  }
  return result;
}

function compareFinalStates(a: SearchState, b: SearchState) {
  if (a.sheets.length !== b.sheets.length) return a.sheets.length - b.sheets.length;
  const areaDifference = compareAreaVectors(a.sheets, b.sheets);
  if (areaDifference !== 0) return areaDifference;
  const aCuts = stateCutCount(a);
  const bCuts = stateCutCount(b);
  if (aCuts !== bCuts) return aCuts - bCuts;
  const lengthDifference = stateCutLength(a) - stateCutLength(b);
  if (lengthDifference !== 0) return lengthDifference;
  const aLargest = Math.max(0, ...a.sheets.flatMap((sheet) => sheet.free.map(rectArea)));
  const bLargest = Math.max(0, ...b.sheets.flatMap((sheet) => sheet.free.map(rectArea)));
  if (aLargest !== bLargest) return bLargest - aLargest;
  const aFragments = a.sheets.reduce((sum, sheet) => sum + sheet.free.length, 0);
  const bFragments = b.sheets.reduce((sum, sheet) => sum + sheet.free.length, 0);
  return aFragments - bFragments;
}

function canShareSheet(a: IPiece, b: IPiece, width: number, height: number, kerf: number) {
  return orientations(a).some((oa) => orientations(b).some((ob) => {
    const sideBySide = oa.w + kerf + ob.w <= width && Math.max(oa.h, ob.h) <= height;
    const stacked = oa.h + kerf + ob.h <= height && Math.max(oa.w, ob.w) <= width;
    return sideBySide || stacked;
  }));
}

function incompatibilityLowerBound(pieces: IPiece[], width: number, height: number, kerf: number) {
  if (pieces.length > 120) return 1;
  const incompatible = pieces.map(() => new Set<number>());
  for (let i = 0; i < pieces.length; i += 1) {
    for (let j = i + 1; j < pieces.length; j += 1) {
      if (!canShareSheet(pieces[i], pieces[j], width, height, kerf)) {
        incompatible[i].add(j);
        incompatible[j].add(i);
      }
    }
  }
  const starts = pieces.map((_, index) => index).sort((a, b) => incompatible[b].size - incompatible[a].size);
  let best = 1;
  for (const start of starts.slice(0, 30)) {
    const clique = [start];
    const candidates = starts.filter((index) => index !== start && incompatible[start].has(index));
    for (const candidate of candidates) {
      if (clique.every((member) => incompatible[member].has(candidate))) clique.push(candidate);
    }
    best = Math.max(best, clique.length);
  }
  return best;
}

function validateState(state: SearchState, expected: IPiece[], width: number, height: number, kerf: number) {
  const placements = state.sheets.flatMap((sheet) => sheet.placements);
  if (placements.length !== expected.length || state.remaining.length !== 0) return false;
  const expectedUids = new Set(expected.map((piece) => piece.uid));
  const seenUids = new Set<string>();
  for (const sheet of state.sheets) {
    for (const placement of sheet.placements) {
      if (!expectedUids.has(placement.uid) || seenUids.has(placement.uid)) return false;
      seenUids.add(placement.uid);
      if (placement.x < 0 || placement.y < 0 || placement.x + placement.pw > width || placement.y + placement.ph > height) return false;
      if (placement.rotated && placement.rotation !== "free") return false;
      if (placement.pw !== (placement.rotated ? placement.h : placement.w) || placement.ph !== (placement.rotated ? placement.w : placement.h)) return false;
    }
    for (let i = 0; i < sheet.placements.length; i += 1) {
      for (let j = i + 1; j < sheet.placements.length; j += 1) {
        const a = sheet.placements[i];
        const b = sheet.placements[j];
        const separatedByCut =
          a.x + a.pw + kerf <= b.x || b.x + b.pw + kerf <= a.x ||
          a.y + a.ph + kerf <= b.y || b.y + b.ph + kerf <= a.y;
        if (!separatedByCut) return false;
      }
    }
  }
  return seenUids.size === expected.length;
}

function solveBeam(pieces: IPiece[], width: number, height: number, kerf: number) {
  const totalArea = pieces.reduce((sum, piece) => sum + areaOf(piece), 0);
  const beamWidth = pieces.length <= 20 ? 180 : pieces.length <= 45 ? 110 : pieces.length <= 100 ? 60 : 32;
  const candidateLimit = pieces.length <= 20 ? 100 : pieces.length <= 45 ? 65 : pieces.length <= 100 ? 40 : 24;
  let exploredStates = 0;
  let beam: SearchState[] = [{ sheets: [blankSheet(width, height, 1)], remaining: pieces, remainingArea: totalArea }];

  for (let placed = 0; placed < pieces.length; placed += 1) {
    const expanded: SearchState[] = [];
    for (const state of beam) {
      let base = state;
      let candidates = enumerateCandidates(base, kerf, candidateLimit);
      if (candidates.length === 0) {
        base = { ...state, sheets: [...state.sheets, blankSheet(width, height, state.sheets.length + 1)] };
        candidates = enumerateCandidates(base, kerf, candidateLimit);
      }
      for (const candidate of candidates) expanded.push(applyCandidate(base, candidate));
    }
    exploredStates += expanded.length;
    if (expanded.length === 0) break;
    beam = selectBeam(expanded, beamWidth, width * height);
  }

  const finals = beam.filter((state) => state.remaining.length === 0 && validateState(state, pieces, width, height, kerf));
  finals.sort(compareFinalStates);
  return { state: finals[0], exploredStates };
}

function convertSheet(sheet: ISheet): PackedSheet {
  return {
    placements: sheet.placements.map((placement) => ({
      id: placement.id,
      name: placement.name,
      width: placement.width,
      height: placement.height,
      qty: placement.qty,
      color: placement.color,
      rotation: placement.rotation,
      instance: placement.instance,
      code: placement.code,
      x: fromUnit(placement.x),
      y: fromUnit(placement.y),
      placedWidth: fromUnit(placement.pw),
      placedHeight: fromUnit(placement.ph),
      rotated: placement.rotated,
    })),
    free: sheet.free.map((rect) => ({ x: fromUnit(rect.x), y: fromUnit(rect.y), w: fromUnit(rect.w), h: fromUnit(rect.h) })),
    cutCount: sheet.cuts.length,
    cutLength: fromUnit(sheet.cuts.reduce((sum, cut) => sum + cut.length, 0)),
  };
}

export function optimize(rows: PieceRow[], boardWidth: number, boardHeight: number, kerf: number, trim: number): OptimizationResult {
  const usableWidth = Math.max(0, toUnit(boardWidth - trim * 2));
  const usableHeight = Math.max(0, toUnit(boardHeight - trim * 2));
  const kerfUnit = toUnit(kerf);
  const pieces = expandPieces(rows);
  const totalArea = pieces.reduce((sum, piece) => sum + areaOf(piece), 0);
  const areaBound = usableWidth * usableHeight > 0 ? Math.ceil(totalArea / (usableWidth * usableHeight)) : 0;
  const incompatibilityBound = pieces.length ? incompatibilityLowerBound(pieces, usableWidth, usableHeight, kerfUnit) : 0;
  const lowerBound = Math.max(areaBound, incompatibilityBound);
  const solved = pieces.length && usableWidth > 0 && usableHeight > 0 ? solveBeam(pieces, usableWidth, usableHeight, kerfUnit) : { state: undefined, exploredStates: 0 };
  const valid = Boolean(solved.state && validateState(solved.state, pieces, usableWidth, usableHeight, kerfUnit));
  const sheets = valid && solved.state ? solved.state.sheets.map(convertSheet) : [];
  const sheetArea = boardWidth * boardHeight;
  const usableSheetArea = fromUnit(usableWidth) * fromUnit(usableHeight);
  const totalAreaCm = totalArea / (SCALE * SCALE);
  const trimCutCount = trim > 0 ? sheets.length * 4 : 0;
  const trimCutLength = trim > 0 ? sheets.length * Math.max(0, 2 * (boardWidth + boardHeight) - 4 * trim) : 0;
  const totalCutCount = sheets.reduce((sum, sheet) => sum + sheet.cutCount, 0) + trimCutCount;
  const totalCutLength = sheets.reduce((sum, sheet) => sum + sheet.cutLength, 0) + trimCutLength;
  return {
    sheets,
    totalPieces: pieces.length,
    totalArea: totalAreaCm,
    sheetArea,
    usableSheetArea,
    lowerBound,
    efficiency: sheetArea * sheets.length > 0 ? totalAreaCm / (sheetArea * sheets.length) * 100 : 0,
    unusedArea: Math.max(0, sheetArea * sheets.length - totalAreaCm),
    totalCutCount,
    totalCutLength,
    solver: {
      method: "Beam search guilhotinado multi-heurística",
      exploredStates: solved.exploredStates,
      valid,
      optimalSheetCount: valid && sheets.length === lowerBound,
    },
  };
}
