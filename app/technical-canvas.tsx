"use client";

import { useEffect, useRef } from "react";
import type { PackedSheet } from "./optimizer";

type Props = {
  sheet: PackedSheet;
  boardWidth: number;
  boardHeight: number;
  selectedCutOrder: number | null;
};

const labelNumber = (value: number) => new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: Number.isInteger(value) ? 0 : 1,
  maximumFractionDigits: 2,
}).format(value);

export default function TechnicalCanvas({ sheet, boardWidth, boardHeight, selectedCutOrder }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!stage || !canvas) return;

    const draw = () => {
      const availableWidth = Math.max(760, stage.clientWidth || 760);
      const leftMargin = 72;
      const right = 28;
      const top = 60;
      const bottom = 44;
      const contentWidth = availableWidth - leftMargin - right;
      const scale = Math.min(contentWidth / boardWidth, 760 / boardHeight);
      const boardPixelWidth = boardWidth * scale;
      const left = leftMargin + (contentWidth - boardPixelWidth) / 2;
      const boardPixelHeight = boardHeight * scale;
      const cssHeight = Math.ceil(top + boardPixelHeight + bottom);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(availableWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
      canvas.style.width = `${availableWidth}px`;
      canvas.style.height = `${cssHeight}px`;

      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, availableWidth, cssHeight);

      const sx = (value: number) => left + value * scale;
      const sy = (value: number) => top + value * scale;
      const sw = (value: number) => value * scale;
      const sh = (value: number) => value * scale;
      context.fillStyle = "#eee6d5";
      context.fillRect(left, top, boardPixelWidth, boardPixelHeight);

      context.save();
      context.beginPath();
      context.rect(left, top, boardPixelWidth, boardPixelHeight);
      context.clip();
      context.strokeStyle = "rgba(102, 82, 44, .09)";
      context.lineWidth = 1;
      for (let y = top + 8; y < top + boardPixelHeight; y += 13) {
        context.beginPath();
        context.moveTo(left, y);
        context.bezierCurveTo(left + boardPixelWidth * .28, y - 4, left + boardPixelWidth * .64, y + 5, left + boardPixelWidth, y - 1);
        context.stroke();
      }
      context.restore();

      const usable = sheet.usableBounds;
      if (usable.x > 0 || usable.y > 0 || usable.w < boardWidth || usable.h < boardHeight) {
        context.save();
        context.fillStyle = "rgba(70, 76, 73, .17)";
        context.fillRect(left, top, boardPixelWidth, sw(usable.y));
        context.fillRect(left, sy(usable.y + usable.h), boardPixelWidth, Math.max(0, top + boardPixelHeight - sy(usable.y + usable.h)));
        context.fillRect(left, sy(usable.y), sw(usable.x), sh(usable.h));
        context.fillRect(sx(usable.x + usable.w), sy(usable.y), Math.max(0, left + boardPixelWidth - sx(usable.x + usable.w)), sh(usable.h));
        context.setLineDash([5, 4]);
        context.strokeStyle = "#8d3f35";
        context.lineWidth = 1.25;
        context.strokeRect(sx(usable.x), sy(usable.y), sw(usable.w), sh(usable.h));
        context.restore();
      }

      sheet.free.forEach((rect) => {
        const x = sx(rect.x);
        const y = sy(rect.y);
        const width = sw(rect.w);
        const height = sh(rect.h);
        context.fillStyle = "rgba(255,255,255,.24)";
        context.fillRect(x, y, width, height);
        context.strokeStyle = "rgba(65, 73, 69, .18)";
        context.lineWidth = 1;
        context.strokeRect(x, y, width, height);
        context.save();
        context.beginPath();
        context.rect(x, y, width, height);
        context.clip();
        context.strokeStyle = "rgba(79, 87, 82, .1)";
        for (let offset = -height; offset < width + height; offset += 12) {
          context.beginPath();
          context.moveTo(x + offset, y + height);
          context.lineTo(x + offset + height, y);
          context.stroke();
        }
        context.restore();
      });

      sheet.placements.forEach((piece) => {
        const x = sx(piece.x);
        const y = sy(piece.y);
        const width = sw(piece.placedWidth);
        const height = sh(piece.placedHeight);
        context.fillStyle = piece.color;
        context.fillRect(x, y, width, height);
        context.strokeStyle = "#17241f";
        context.lineWidth = 1.25;
        context.strokeRect(x, y, width, height);

        context.save();
        context.beginPath();
        context.rect(x + 1, y + 1, Math.max(0, width - 2), Math.max(0, height - 2));
        context.clip();
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.fillStyle = "#12201a";
        const codeSize = Math.max(12, Math.min(18, Math.min(width, height) * .22));
        context.font = `700 ${codeSize}px Geist, Arial, sans-serif`;
        context.fillText(piece.code, x + width / 2, y + height / 2 - (Math.min(width, height) > 42 ? 8 : 0));
        if (width > 58 && height > 36) {
          context.font = "600 11px 'Geist Mono', Consolas, monospace";
          context.fillText(`${labelNumber(piece.placedWidth)} × ${labelNumber(piece.placedHeight)}`, x + width / 2, y + height / 2 + 10);
        }
        if (piece.rotated && width > 28 && height > 28) {
          context.textAlign = "right";
          context.textBaseline = "top";
          context.font = "700 12px Geist, Arial, sans-serif";
          context.fillText("↻", x + width - 5, y + 4);
        }
        context.restore();
      });

      sheet.cuts.forEach((cut) => {
        const selected = cut.order === selectedCutOrder;
        const band = cut.kerfBand;
        if (band.w > 0 && band.h > 0) {
          context.fillStyle = selected ? "rgba(218, 91, 54, .58)" : "rgba(190, 87, 55, .23)";
          context.fillRect(sx(band.x), sy(band.y), sw(band.w), sh(band.h));
        }
        if (selected) {
          context.save();
          context.setLineDash([7, 5]);
          context.strokeStyle = "rgba(37, 91, 71, .68)";
          context.lineWidth = 2;
          context.strokeRect(sx(cut.parentRect.x), sy(cut.parentRect.y), sw(cut.parentRect.w), sh(cut.parentRect.h));
          context.restore();
        }
        context.beginPath();
        context.moveTo(sx(cut.x1), sy(cut.y1));
        context.lineTo(sx(cut.x2), sy(cut.y2));
        context.strokeStyle = selected ? "#b63224" : cut.kind === "trim" ? "#8f4a38" : "rgba(64, 44, 35, .62)";
        context.lineWidth = selected ? 3 : 1.15;
        context.stroke();

        const midX = sx((cut.x1 + cut.x2) / 2);
        const midY = sy((cut.y1 + cut.y2) / 2);
        const radius = selected ? 12 : 10;
        context.beginPath();
        context.arc(midX, midY, radius, 0, Math.PI * 2);
        context.fillStyle = selected ? "#b63224" : "#263b32";
        context.fill();
        context.fillStyle = "#fff";
        context.textAlign = "center";
        context.textBaseline = "middle";
        context.font = `700 ${selected ? 12 : 11}px Geist, Arial, sans-serif`;
        context.fillText(String(cut.order), midX, midY + .5);
      });

      context.strokeStyle = "#17241f";
      context.lineWidth = 2;
      context.strokeRect(left, top, boardPixelWidth, boardPixelHeight);

      context.strokeStyle = "#5f6a64";
      context.fillStyle = "#45514b";
      context.lineWidth = 1;
      context.font = "600 12px 'Geist Mono', Consolas, monospace";
      context.textAlign = "center";
      context.textBaseline = "bottom";
      context.beginPath();
      context.moveTo(left, 30);
      context.lineTo(left + boardPixelWidth, 30);
      context.moveTo(left, 24);
      context.lineTo(left, 36);
      context.moveTo(left + boardPixelWidth, 24);
      context.lineTo(left + boardPixelWidth, 36);
      context.stroke();
      context.fillText(`${labelNumber(boardWidth)} cm`, left + boardPixelWidth / 2, 24);

      context.save();
      context.translate(left - 45, top + boardPixelHeight / 2);
      context.rotate(-Math.PI / 2);
      context.textAlign = "center";
      context.fillText(`${labelNumber(boardHeight)} cm`, 0, -8);
      context.restore();
      context.beginPath();
      context.moveTo(left - 30, top);
      context.lineTo(left - 30, top + boardPixelHeight);
      context.moveTo(left - 36, top);
      context.lineTo(left - 24, top);
      context.moveTo(left - 36, top + boardPixelHeight);
      context.lineTo(left - 24, top + boardPixelHeight);
      context.stroke();

      context.fillStyle = "#17241f";
      context.textAlign = "left";
      context.textBaseline = "top";
      context.font = "700 10px 'Geist Mono', Consolas, monospace";
      context.fillText("0,0", left + 5, top + 5);
      context.font = "500 10px Geist, Arial, sans-serif";
      context.fillStyle = "#68736d";
      context.fillText("X →", left + 5, top + 20);
      context.save();
      context.translate(left + 5, top + 35);
      context.rotate(Math.PI / 2);
      context.fillText("Y →", 0, 0);
      context.restore();

      const selectedCut = sheet.cuts.find((cut) => cut.order === selectedCutOrder);
      const scroll = scrollRef.current;
      if (selectedCut && scroll && scroll.scrollWidth > scroll.clientWidth) {
        const cutCenterX = sx((selectedCut.x1 + selectedCut.x2) / 2);
        const nextScrollLeft = Math.max(0, Math.min(scroll.scrollWidth - scroll.clientWidth, cutCenterX - scroll.clientWidth / 2));
        window.requestAnimationFrame(() => scroll.scrollTo({ left: nextScrollLeft, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
      }
    };

    const observer = new ResizeObserver(draw);
    observer.observe(stage);
    draw();
    return () => observer.disconnect();
  }, [sheet, boardWidth, boardHeight, selectedCutOrder]);

  return (
    <div className="technical-scroll" ref={scrollRef} tabIndex={0} aria-label="Desenho técnico com rolagem horizontal em telas pequenas">
      <div className="technical-stage" ref={stageRef}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Plano técnico da chapa de ${labelNumber(boardWidth)} por ${labelNumber(boardHeight)} centímetros, com ${sheet.placements.length} peças e ${sheet.cuts.length} cortes numerados.`}
        >
          O desenho técnico desta chapa também está descrito nas tabelas de coordenadas e sequência de cortes abaixo.
        </canvas>
      </div>
    </div>
  );
}
