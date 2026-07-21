export type RotationMode = "free" | "locked";
export type CutStrategy = "economica" | "equilibrada" | "facil";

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

export type CutLine = {
  order: number;
  kind: "trim" | "production";
  axis: "vertical" | "horizontal";
  stage: 0 | 1 | 2;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
  finishedAt: number;
  bladeCenter: number;
  kerf: number;
  kerfSide: "negative" | "positive";
  kerfBand: { x: number; y: number; w: number; h: number };
  parentRect: FreeRect;
  regionId: string;
  dependsOn: number | null;
  referenceEdge: "left" | "top";
  localFinishedOffset: number;
  localBladeOffset: number;
  releasedPieceCodes: string[];
};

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
  usableBounds: FreeRect;
  cuts: CutLine[];
  alreadyFreePieceCodes: string[];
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
  board: { width: number; height: number; kerf: number; trim: number };
  coordinateSystem: {
    origin: "top-left";
    xDirection: "right";
    yDirection: "down";
    unit: "cm";
    precision: 0.01;
  };
  solver: {
    method: string;
    exploredStates: number;
    valid: boolean;
    optimalSheetCount: boolean;
    strategy?: CutStrategy;
  };
};

type IRect = { x: number; y: number; w: number; h: number; path: string };
type IPiece = PieceRow & { uid: string; instance: number; code: string; w: number; h: number };
type IPlacement = IPiece & { x: number; y: number; pw: number; ph: number; rotated: boolean; sourcePath: string; releaseCutIndex?: number };
type CutOperation = {
  axis: "vertical" | "horizontal";
  stage: 1 | 2;
  length: number;
  path: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  finishedAt: number;
  bladeCenter: number;
  kerf: number;
  kerfSide: "negative" | "positive";
  kerfBand: { x: number; y: number; w: number; h: number };
  parentRect: IRect;
};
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
  rectPath: string;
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
  const right = corner.endsWith("r");
  const bottom = corner.startsWith("b");
  const visibleKerfX = Math.min(kerf, Math.max(0, gapX));
  const visibleKerfY = Math.min(kerf, Math.max(0, gapY));
  const verticalEdge = right ? px : px + pw;
  const horizontalEdge = bottom ? py : py + ph;
  const verticalBandX = right ? verticalEdge - visibleKerfX : verticalEdge;
  const horizontalBandY = bottom ? horizontalEdge - visibleKerfY : horizontalEdge;
  const verticalSide = right ? "negative" as const : "positive" as const;
  const horizontalSide = bottom ? "negative" as const : "positive" as const;
  const addVerticalCut = (y: number, length: number, stage: 1 | 2, path: string, parentRect: IRect) => cuts.push({
    axis: "vertical",
    stage,
    length,
    path,
    x1: verticalEdge,
    y1: y,
    x2: verticalEdge,
    y2: y + length,
    finishedAt: verticalEdge,
    bladeCenter: verticalEdge + (verticalSide === "positive" ? kerf / 2 : -kerf / 2),
    kerf,
    kerfSide: verticalSide,
    kerfBand: { x: verticalBandX, y, w: visibleKerfX, h: length },
    parentRect,
  });
  const addHorizontalCut = (x: number, length: number, stage: 1 | 2, path: string, parentRect: IRect) => cuts.push({
    axis: "horizontal",
    stage,
    length,
    path,
    x1: x,
    y1: horizontalEdge,
    x2: x + length,
    y2: horizontalEdge,
    finishedAt: horizontalEdge,
    bladeCenter: horizontalEdge + (horizontalSide === "positive" ? kerf / 2 : -kerf / 2),
    kerf,
    kerfSide: horizontalSide,
    kerfBand: { x, y: horizontalBandY, w: length, h: visibleKerfY },
    parentRect,
  });
  const add = (x: number, y: number, w: number, h: number, suffix: string, basePath = rect.path) => {
    if (w > 0 && h > 0) children.push({ x, y, w, h, path: `${basePath}.${suffix}` });
  };

  if (firstCut === "vertical") {
    if (gapX > 0) addVerticalCut(rect.y, rect.h, 1, rect.path, rect);
    const stripPath = gapX > 0 ? `${rect.path}.piece-strip` : rect.path;
    if (gapY > 0) addHorizontalCut(px, pw, 2, stripPath, { x: px, y: rect.y, w: pw, h: rect.h, path: stripPath });
    if (corner === "tl") {
      add(rect.x + pw + kerf, rect.y, remW, rect.h, "right");
      add(rect.x, rect.y + ph + kerf, pw, remH, "bottom", stripPath);
    } else if (corner === "tr") {
      add(rect.x, rect.y, remW, rect.h, "left");
      add(px, rect.y + ph + kerf, pw, remH, "bottom", stripPath);
    } else if (corner === "bl") {
      add(rect.x + pw + kerf, rect.y, remW, rect.h, "right");
      add(rect.x, rect.y, pw, remH, "top", stripPath);
    } else {
      add(rect.x, rect.y, remW, rect.h, "left");
      add(px, rect.y, pw, remH, "top", stripPath);
    }
  } else {
    if (gapY > 0) addHorizontalCut(rect.x, rect.w, 1, rect.path, rect);
    const stripPath = gapY > 0 ? `${rect.path}.piece-strip` : rect.path;
    if (gapX > 0) addVerticalCut(py, ph, 2, stripPath, { x: rect.x, y: py, w: rect.w, h: ph, path: stripPath });
    if (corner === "tl") {
      add(rect.x, rect.y + ph + kerf, rect.w, remH, "bottom");
      add(rect.x + pw + kerf, rect.y, remW, ph, "right", stripPath);
    } else if (corner === "tr") {
      add(rect.x, rect.y + ph + kerf, rect.w, remH, "bottom");
      add(rect.x, rect.y, remW, ph, "left", stripPath);
    } else if (corner === "bl") {
      add(rect.x, rect.y, rect.w, remH, "top");
      add(rect.x + pw + kerf, py, remW, ph, "right", stripPath);
    } else {
      add(rect.x, rect.y, rect.w, remH, "top");
      add(rect.x, py, remW, ph, "left", stripPath);
    }
  }

  cuts.forEach((cut, index) => { cut.stage = (index + 1) as 1 | 2; });
  return { px, py, children, cuts };
}

function candidateKey(candidate: Candidate) {
  const children = candidate.children
    .map((rect) => `${rect.x},${rect.y},${rect.w},${rect.h}`)
    .sort()
    .join("|");
  return `${candidate.pieceIndex}:${candidate.rectIndex}:${candidate.px}:${candidate.py}:${candidate.pw}:${candidate.ph}:${children}`;
}

function enumerateCandidates(state: SearchState, kerf: number, limit: number, strategy: CutStrategy) {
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
              rectPath: rect.path,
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

  let profiles: ((a: Candidate, b: Candidate) => number)[];
  if (strategy === "economica") {
    profiles = [
      (a: Candidate, b: Candidate) => a.waste - b.waste || a.shortSide - b.shortSide,
      (a: Candidate, b: Candidate) => b.largestChild - a.largestChild || a.waste - b.waste,
      (a: Candidate, b: Candidate) => b.pw * b.ph - a.pw * a.ph || a.waste - b.waste,
      (a: Candidate, b: Candidate) => a.shortSide - b.shortSide || a.waste - b.waste,
      (a: Candidate, b: Candidate) => a.cuts.length - b.cuts.length || a.cuts.reduce((s, cut) => s + cut.length, 0) - b.cuts.reduce((s, cut) => s + cut.length, 0),
    ];
  } else if (strategy === "facil") {
    profiles = [
      (a: Candidate, b: Candidate) => a.cuts.length - b.cuts.length || a.cuts.reduce((s, cut) => s + cut.length, 0) - b.cuts.reduce((s, cut) => s + cut.length, 0),
      (a: Candidate, b: Candidate) => a.waste - b.waste || a.cuts.length - b.cuts.length,
      (a: Candidate, b: Candidate) => a.shortSide - b.shortSide || a.cuts.length - b.cuts.length,
      (a: Candidate, b: Candidate) => b.largestChild - a.largestChild || a.cuts.length - b.cuts.length,
      (a: Candidate, b: Candidate) => b.pw * b.ph - a.pw * a.ph || a.cuts.length - b.cuts.length,
    ];
  } else {
    // "equilibrada"
    profiles = [
      (a: Candidate, b: Candidate) => a.waste - b.waste || a.shortSide - b.shortSide,
      (a: Candidate, b: Candidate) => a.shortSide - b.shortSide || a.waste - b.waste,
      (a: Candidate, b: Candidate) => b.largestChild - a.largestChild || a.waste - b.waste,
      (a: Candidate, b: Candidate) => a.cuts.length - b.cuts.length || a.cuts.reduce((s, cut) => s + cut.length, 0) - b.cuts.reduce((s, cut) => s + cut.length, 0),
      (a: Candidate, b: Candidate) => b.pw * b.ph - a.pw * a.ph || a.waste - b.waste,
    ];
  }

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
  const releaseCutIndex = candidate.cuts.length > 0
    ? sheet.cuts.length + candidate.cuts.length - 1
    : [...sheet.cuts].map((cut, index) => ({ cut, index })).reverse().find(({ cut }) => candidate.rectPath.startsWith(`${cut.path}.`))?.index;
  const nextSheet: ISheet = {
    placements: [...sheet.placements, {
      ...piece,
      x: candidate.px,
      y: candidate.py,
      pw: candidate.pw,
      ph: candidate.ph,
      rotated: candidate.rotated,
      sourcePath: candidate.rectPath,
      releaseCutIndex,
    }],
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

function compareStates(a: SearchState, b: SearchState, usableArea: number, strategy: CutStrategy) {
  const estimateDifference = estimatedSheetCount(a, usableArea) - estimatedSheetCount(b, usableArea);
  if (estimateDifference !== 0) return estimateDifference;
  if (a.sheets.length !== b.sheets.length) return a.sheets.length - b.sheets.length;

  if (strategy === "facil") {
    const cutCountDifference = stateCutCount(a) - stateCutCount(b);
    if (cutCountDifference !== 0) return cutCountDifference;
    const cutLengthDifference = stateCutLength(a) - stateCutLength(b);
    if (cutLengthDifference !== 0) return cutLengthDifference;
    const areaDifference = compareAreaVectors(a.sheets, b.sheets);
    if (areaDifference !== 0) return areaDifference;
  } else if (strategy === "economica") {
    const areaDifference = compareAreaVectors(a.sheets, b.sheets);
    if (areaDifference !== 0) return areaDifference;
    const aSheet = a.sheets[a.sheets.length - 1];
    const bSheet = b.sheets[b.sheets.length - 1];
    const largestFreeDifference = Math.max(0, ...bSheet.free.map(rectArea)) - Math.max(0, ...aSheet.free.map(rectArea));
    if (largestFreeDifference !== 0) return largestFreeDifference;
    const cutCountDifference = stateCutCount(a) - stateCutCount(b);
    if (cutCountDifference !== 0) return cutCountDifference;
    const cutLengthDifference = stateCutLength(a) - stateCutLength(b);
    if (cutLengthDifference !== 0) return cutLengthDifference;
  } else {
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
  }

  const aSheet = a.sheets[a.sheets.length - 1];
  const bSheet = b.sheets[b.sheets.length - 1];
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

function selectBeam(states: SearchState[], width: number, usableArea: number, strategy: CutStrategy) {
  states.sort((a, b) => compareStates(a, b, usableArea, strategy));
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

function compareFinalStates(a: SearchState, b: SearchState, strategy: CutStrategy) {
  if (a.sheets.length !== b.sheets.length) return a.sheets.length - b.sheets.length;

  if (strategy === "facil") {
    const aCuts = stateCutCount(a);
    const bCuts = stateCutCount(b);
    if (aCuts !== bCuts) return aCuts - bCuts;
    const lengthDifference = stateCutLength(a) - stateCutLength(b);
    if (lengthDifference !== 0) return lengthDifference;
    const areaDifference = compareAreaVectors(a.sheets, b.sheets);
    if (areaDifference !== 0) return areaDifference;
  } else if (strategy === "economica") {
    const areaDifference = compareAreaVectors(a.sheets, b.sheets);
    if (areaDifference !== 0) return areaDifference;
    const aLargest = Math.max(0, ...a.sheets.flatMap((sheet) => sheet.free.map(rectArea)));
    const bLargest = Math.max(0, ...b.sheets.flatMap((sheet) => sheet.free.map(rectArea)));
    if (aLargest !== bLargest) return bLargest - aLargest;
    const aCuts = stateCutCount(a);
    const bCuts = stateCutCount(b);
    if (aCuts !== bCuts) return aCuts - bCuts;
    const lengthDifference = stateCutLength(a) - stateCutLength(b);
    if (lengthDifference !== 0) return lengthDifference;
  } else {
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
  }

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

function solveBeam(pieces: IPiece[], width: number, height: number, kerf: number, strategy: CutStrategy) {
  const totalArea = pieces.reduce((sum, piece) => sum + areaOf(piece), 0);
  const beamWidth = pieces.length <= 20 ? 180 : pieces.length <= 45 ? 110 : pieces.length <= 100 ? 60 : 32;
  const candidateLimit = pieces.length <= 20 ? 100 : pieces.length <= 45 ? 65 : pieces.length <= 100 ? 40 : 24;
  let exploredStates = 0;
  let beam: SearchState[] = [{ sheets: [blankSheet(width, height, 1)], remaining: pieces, remainingArea: totalArea }];

  for (let placed = 0; placed < pieces.length; placed += 1) {
    const expanded: SearchState[] = [];
    for (const state of beam) {
      let base = state;
      let candidates = enumerateCandidates(base, kerf, candidateLimit, strategy);
      if (candidates.length === 0) {
        base = { ...state, sheets: [...state.sheets, blankSheet(width, height, state.sheets.length + 1)] };
        candidates = enumerateCandidates(base, kerf, candidateLimit, strategy);
      }
      for (const candidate of candidates) expanded.push(applyCandidate(base, candidate));
    }
    exploredStates += expanded.length;
    if (expanded.length === 0) break;
    beam = selectBeam(expanded, beamWidth, width * height, strategy);
  }

  const finals = beam.filter((state) => state.remaining.length === 0 && validateState(state, pieces, width, height, kerf));
  finals.sort((a, b) => compareFinalStates(a, b, strategy));
  return { state: finals[0], exploredStates };
}

function createTrimCuts(boardWidth: number, boardHeight: number, trim: number, kerf: number): CutLine[] {
  if (trim <= 0) return [];
  const visibleKerf = Math.min(kerf, trim);
  const usableWidth = Math.max(0, boardWidth - trim * 2);
  const fullSheet = { x: 0, y: 0, w: boardWidth, h: boardHeight };
  const afterLeftTrim = { x: trim, y: 0, w: boardWidth - trim, h: boardHeight };
  const afterVerticalTrims = { x: trim, y: 0, w: usableWidth, h: boardHeight };
  const afterTopTrim = { x: trim, y: trim, w: usableWidth, h: boardHeight - trim };
  return [
    {
      order: 1, kind: "trim", axis: "vertical", stage: 0,
      x1: trim, y1: 0, x2: trim, y2: boardHeight, length: boardHeight,
      finishedAt: trim, bladeCenter: trim - kerf / 2, kerf, kerfSide: "negative",
      kerfBand: { x: Math.max(0, trim - visibleKerf), y: 0, w: visibleKerf, h: boardHeight }, parentRect: fullSheet,
      regionId: "CHAPA", dependsOn: null, referenceEdge: "left",
      localFinishedOffset: trim, localBladeOffset: trim - kerf / 2, releasedPieceCodes: [],
    },
    {
      order: 2, kind: "trim", axis: "vertical", stage: 0,
      x1: boardWidth - trim, y1: 0, x2: boardWidth - trim, y2: boardHeight, length: boardHeight,
      finishedAt: boardWidth - trim, bladeCenter: boardWidth - trim + kerf / 2, kerf, kerfSide: "positive",
      kerfBand: { x: boardWidth - trim, y: 0, w: visibleKerf, h: boardHeight }, parentRect: afterLeftTrim,
      regionId: "T01", dependsOn: 1, referenceEdge: "left",
      localFinishedOffset: boardWidth - trim * 2, localBladeOffset: boardWidth - trim * 2 + kerf / 2, releasedPieceCodes: [],
    },
    {
      order: 3, kind: "trim", axis: "horizontal", stage: 0,
      x1: trim, y1: trim, x2: boardWidth - trim, y2: trim, length: usableWidth,
      finishedAt: trim, bladeCenter: trim - kerf / 2, kerf, kerfSide: "negative",
      kerfBand: { x: trim, y: Math.max(0, trim - visibleKerf), w: usableWidth, h: visibleKerf }, parentRect: afterVerticalTrims,
      regionId: "T02", dependsOn: 2, referenceEdge: "top",
      localFinishedOffset: trim, localBladeOffset: trim - kerf / 2, releasedPieceCodes: [],
    },
    {
      order: 4, kind: "trim", axis: "horizontal", stage: 0,
      x1: trim, y1: boardHeight - trim, x2: boardWidth - trim, y2: boardHeight - trim, length: usableWidth,
      finishedAt: boardHeight - trim, bladeCenter: boardHeight - trim + kerf / 2, kerf, kerfSide: "positive",
      kerfBand: { x: trim, y: boardHeight - trim, w: usableWidth, h: visibleKerf }, parentRect: afterTopTrim,
      regionId: "T03", dependsOn: 3, referenceEdge: "top",
      localFinishedOffset: boardHeight - trim * 2, localBladeOffset: boardHeight - trim * 2 + kerf / 2, releasedPieceCodes: [],
    },
  ];
}

function convertSheet(sheet: ISheet, boardWidth: number, boardHeight: number, trim: number, kerf: number): PackedSheet {
  let trimCuts = createTrimCuts(boardWidth, boardHeight, trim, kerf);
  const rootPieceCodes = sheet.placements.filter((placement) => placement.releaseCutIndex === undefined).map((placement) => placement.code);
  if (trimCuts.length && rootPieceCodes.length) {
    trimCuts = trimCuts.map((cut, index) => index === trimCuts.length - 1 ? { ...cut, releasedPieceCodes: rootPieceCodes } : cut);
  }
  const releasedByCut = new Map<number, string[]>();
  sheet.placements.forEach((placement) => {
    if (placement.releaseCutIndex === undefined) return;
    const codes = releasedByCut.get(placement.releaseCutIndex) ?? [];
    codes.push(placement.code);
    releasedByCut.set(placement.releaseCutIndex, codes);
  });
  const regionIds = new Map<string, string>();
  let regionCounter = 0;
  const regionIdFor = (path: string) => {
    if (/^sheet-\d+$/.test(path)) return "ÁREA ÚTIL";
    if (!regionIds.has(path)) {
      regionCounter += 1;
      regionIds.set(path, `P${String(regionCounter).padStart(2, "0")}`);
    }
    return regionIds.get(path)!;
  };
  const productionCuts: CutLine[] = sheet.cuts.map((cut, index) => {
    const dependencyIndex = sheet.cuts.slice(0, index).map((previous, previousIndex) => ({ previous, previousIndex })).reverse()
      .find(({ previous }) => cut.path.startsWith(`${previous.path}.`))?.previousIndex;
    const parentRect = {
      x: fromUnit(cut.parentRect.x) + trim,
      y: fromUnit(cut.parentRect.y) + trim,
      w: fromUnit(cut.parentRect.w),
      h: fromUnit(cut.parentRect.h),
    };
    const parentStart = cut.axis === "vertical" ? parentRect.x : parentRect.y;
    const finishedAt = fromUnit(cut.finishedAt) + trim;
    const bladeCenter = fromUnit(cut.bladeCenter) + trim;
    return {
      order: trimCuts.length + index + 1,
      kind: "production" as const,
      axis: cut.axis,
      stage: cut.stage,
      x1: fromUnit(cut.x1) + trim,
      y1: fromUnit(cut.y1) + trim,
      x2: fromUnit(cut.x2) + trim,
      y2: fromUnit(cut.y2) + trim,
      length: fromUnit(cut.length),
      finishedAt,
      bladeCenter,
      kerf: fromUnit(cut.kerf),
      kerfSide: cut.kerfSide,
      kerfBand: {
        x: fromUnit(cut.kerfBand.x) + trim,
        y: fromUnit(cut.kerfBand.y) + trim,
        w: fromUnit(cut.kerfBand.w),
        h: fromUnit(cut.kerfBand.h),
      },
      parentRect,
      regionId: regionIdFor(cut.path),
      dependsOn: dependencyIndex === undefined ? (trimCuts.at(-1)?.order ?? null) : trimCuts.length + dependencyIndex + 1,
      referenceEdge: cut.axis === "vertical" ? "left" as const : "top" as const,
      localFinishedOffset: finishedAt - parentStart,
      localBladeOffset: bladeCenter - parentStart,
      releasedPieceCodes: releasedByCut.get(index) ?? [],
    };
  });
  const cuts = [...trimCuts, ...productionCuts];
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
      x: fromUnit(placement.x) + trim,
      y: fromUnit(placement.y) + trim,
      placedWidth: fromUnit(placement.pw),
      placedHeight: fromUnit(placement.ph),
      rotated: placement.rotated,
    })),
    free: sheet.free.map((rect) => ({ x: fromUnit(rect.x) + trim, y: fromUnit(rect.y) + trim, w: fromUnit(rect.w), h: fromUnit(rect.h) })),
    usableBounds: { x: trim, y: trim, w: Math.max(0, boardWidth - trim * 2), h: Math.max(0, boardHeight - trim * 2) },
    cuts,
    alreadyFreePieceCodes: trimCuts.length ? [] : rootPieceCodes,
    cutCount: cuts.length,
    cutLength: cuts.reduce((sum, cut) => sum + cut.length, 0),
  };
}

export function optimize(
  rows: PieceRow[],
  boardWidth: number,
  boardHeight: number,
  kerf: number,
  trim: number,
  strategy: CutStrategy = "equilibrada",
): OptimizationResult {
  const boardWidthUnit = toUnit(boardWidth);
  const boardHeightUnit = toUnit(boardHeight);
  const trimUnit = toUnit(trim);
  const kerfUnit = toUnit(kerf);
  const normalizedBoardWidth = fromUnit(boardWidthUnit);
  const normalizedBoardHeight = fromUnit(boardHeightUnit);
  const normalizedTrim = fromUnit(trimUnit);
  const normalizedKerf = fromUnit(kerfUnit);
  const usableWidth = Math.max(0, boardWidthUnit - trimUnit * 2);
  const usableHeight = Math.max(0, boardHeightUnit - trimUnit * 2);
  const pieces = expandPieces(rows);
  const totalArea = pieces.reduce((sum, piece) => sum + areaOf(piece), 0);
  const areaBound = usableWidth * usableHeight > 0 ? Math.ceil(totalArea / (usableWidth * usableHeight)) : 0;
  const incompatibilityBound = pieces.length ? incompatibilityLowerBound(pieces, usableWidth, usableHeight, kerfUnit) : 0;
  const lowerBound = Math.max(areaBound, incompatibilityBound);
  const solved = pieces.length && usableWidth > 0 && usableHeight > 0 ? solveBeam(pieces, usableWidth, usableHeight, kerfUnit, strategy) : { state: undefined, exploredStates: 0 };
  const valid = Boolean(solved.state && validateState(solved.state, pieces, usableWidth, usableHeight, kerfUnit));
  const sheets = valid && solved.state ? solved.state.sheets.map((sheet) => convertSheet(sheet, normalizedBoardWidth, normalizedBoardHeight, normalizedTrim, normalizedKerf)) : [];
  const sheetArea = normalizedBoardWidth * normalizedBoardHeight;
  const usableSheetArea = fromUnit(usableWidth) * fromUnit(usableHeight);
  const totalAreaCm = totalArea / (SCALE * SCALE);
  const totalCutCount = sheets.reduce((sum, sheet) => sum + sheet.cutCount, 0);
  const totalCutLength = sheets.reduce((sum, sheet) => sum + sheet.cutLength, 0);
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
    board: { width: normalizedBoardWidth, height: normalizedBoardHeight, kerf: normalizedKerf, trim: normalizedTrim },
    coordinateSystem: { origin: "top-left", xDirection: "right", yDirection: "down", unit: "cm", precision: 0.01 },
    solver: {
      method: "Beam search guilhotinado multi-heurística",
      exploredStates: solved.exploredStates,
      valid,
      optimalSheetCount: valid && sheets.length === lowerBound,
      strategy,
    },
  };
}
