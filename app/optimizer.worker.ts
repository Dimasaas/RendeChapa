import { optimize, type PieceRow, type CutStrategy } from "./optimizer";

type OptimizationRequest = {
  rows: PieceRow[];
  boardWidth: number;
  boardHeight: number;
  kerf: number;
  trim: number;
  strategy: CutStrategy;
};

self.onmessage = (event: MessageEvent<OptimizationRequest>) => {
  const { rows, boardWidth, boardHeight, kerf, trim, strategy } = event.data;
  self.postMessage(optimize(rows, boardWidth, boardHeight, kerf, trim, strategy));
};

export {};
