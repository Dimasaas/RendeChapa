import { optimize, type PieceRow } from "./optimizer";

type OptimizationRequest = {
  rows: PieceRow[];
  boardWidth: number;
  boardHeight: number;
  kerf: number;
  trim: number;
};

self.onmessage = (event: MessageEvent<OptimizationRequest>) => {
  const { rows, boardWidth, boardHeight, kerf, trim } = event.data;
  self.postMessage(optimize(rows, boardWidth, boardHeight, kerf, trim));
};

export {};
