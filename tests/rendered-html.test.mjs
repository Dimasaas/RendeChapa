import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { optimize } from "../app/optimizer.ts";
import { calculateAccessWindow } from "../app/lib/access-period.ts";

async function render() {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);
  return worker.fetch(
    new Request("http://localhost/", { headers: { accept: "text/html" } }),
    { ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) } },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server renders the production application and metadata", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);
  const html = await response.text();
  assert.match(html, /RendeChapa \| Planejamento de corte para marcenaria/);
  assert.match(html, /RendeChapa/);
  assert.match(html, /Transforme cada chapa em um plano de produção preciso/);
  assert.match(html, /R\$ 49,90/);
  assert.match(html, /sem renovação automática/i);
  assert.match(html, /\/og\.png/);
});

test("production UI keeps the precision and stale-result safeguards", async () => {
  const [page, canvas, optimizer] = await Promise.all([
    readFile(new URL("../app/optimizer-app.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/technical-canvas.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/optimizer.ts", import.meta.url), "utf8"),
  ]);
  assert.match(page, /BAIXAR PROJETO/);
  assert.match(page, /planStale/);
  assert.match(page, /Regulagem local/);
  assert.match(page, /Face acabada global/);
  assert.match(page, /requestSignature !== latestSignatureRef\.current/);
  assert.match(canvas, /selectedCutOrder/);
  assert.match(canvas, /kerfBand/);
  assert.match(optimizer, /releasedPieceCodes/);
  assert.match(optimizer, /localBladeOffset/);
});

test("new projects start empty with safe, functional presets", async () => {
  const page = await readFile(new URL("../app/optimizer-app.tsx", import.meta.url), "utf8");
  assert.match(page, /const DEFAULT_PIECES: PieceRow\[\] = \[\]/);
  assert.match(page, /\{ label: "6 mm", value: "MDF 6 mm" \}/);
  assert.match(page, /\{ label: "15 mm", value: "MDF 15 mm" \}/);
  assert.match(page, /window\.confirm\("Iniciar um novo projeto\?/);
  assert.doesNotMatch(page, /CUT_UTILIZATION_PRESETS/);
});

test("successful registration redirects to login with activation guidance", async () => {
  const [form, loginPage] = await Promise.all([
    readFile(new URL("../app/components/auth-form.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/entrar/page.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(form, /mode === "register"[\s\S]*window\.location\.href = "\/entrar\?cadastro=sucesso"/);
  assert.match(loginPage, /Confira seu e-mail para ativá-la antes de entrar/);
});

test("approved customers become subscribers and the role is manageable by superadmin", async () => {
  const [database, billing, adminPanel] = await Promise.all([
    readFile(new URL("../app/lib/database.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/lib/billing.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/components/admin-panel.tsx", import.meta.url), "utf8"),
  ]);
  assert.match(database, /"subscriber"/);
  assert.match(database, /SET role = 'subscriber'/);
  assert.match(database, /WHERE role = 'subscriber' AND access_expires_at IS NULL/);
  assert.match(billing, /role = CASE WHEN role = 'user' THEN 'subscriber' ELSE role END/);
  assert.match(adminPanel, /<option value="subscriber">Assinante<\/option>/);
});

test("30-day access starts now when expired and stacks after an active period", () => {
  const approvedAt = new Date("2026-07-17T12:00:00.000Z");
  const expired = calculateAccessWindow(new Date("2026-07-10T12:00:00.000Z"), approvedAt);
  assert.equal(expired.startsAt.toISOString(), "2026-07-17T12:00:00.000Z");
  assert.equal(expired.endsAt.toISOString(), "2026-08-16T12:00:00.000Z");

  const active = calculateAccessWindow(new Date("2026-08-01T12:00:00.000Z"), approvedAt);
  assert.equal(active.startsAt.toISOString(), "2026-08-01T12:00:00.000Z");
  assert.equal(active.endsAt.toISOString(), "2026-08-31T12:00:00.000Z");
});

test("production bundle uses the Mercado Pago named configuration export", async () => {
  const serverBundle = await readFile(
    new URL("../dist/standalone/dist/server/index.js", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(serverBundle, /new import_dist\.default\(/);
  assert.match(serverBundle, /new import_dist\.MercadoPagoConfig\(/);
});

test("optimizer emits exact physical cut data and a proven sheet minimum", () => {
  const rows = [
    { id: 1, name: "Peça 35 × 70", width: 35, height: 70, qty: 4, color: "#efb45f", rotation: "free" },
    { id: 2, name: "Peça 70 × 65", width: 70, height: 65, qty: 7, color: "#79b9a7", rotation: "free" },
    { id: 3, name: "Peça 100 × 45", width: 100, height: 45, qty: 6, color: "#83a0d1", rotation: "free" },
  ];
  const result = optimize(rows, 275, 185, 0.3, 0);
  assert.equal(result.solver.valid, true);
  assert.equal(result.sheets.length, 2);
  assert.equal(result.solver.optimalSheetCount, true);
  assert.equal(result.totalPieces, 17);
  for (const sheet of result.sheets) {
    const released = new Set(sheet.cuts.flatMap((cut) => cut.releasedPieceCodes));
    assert.deepEqual([...released].sort(), sheet.placements.map((piece) => piece.code).sort());
    sheet.cuts.forEach((cut, index) => {
      assert.equal(cut.order, index + 1);
      assert.ok(cut.dependsOn === null || cut.dependsOn < cut.order);
      const parentStart = cut.axis === "vertical" ? cut.parentRect.x : cut.parentRect.y;
      assert.ok(Math.abs(cut.localBladeOffset - (cut.bladeCenter - parentStart)) < 1e-9);
    });
  }
});

test("one guillotine cut can release both exact-fit pieces", () => {
  const result = optimize([
    { id: 1, name: "A", width: 50, height: 50, qty: 2, color: "#999", rotation: "locked" },
  ], 100.3, 50, 0.3, 0);
  assert.equal(result.sheets.length, 1);
  assert.equal(result.sheets[0].cuts.length, 1);
  assert.deepEqual([...result.sheets[0].cuts[0].releasedPieceCodes].sort(), ["A1", "A2"]);
  assert.equal(result.sheets[0].cuts[0].stage, 1);
});

test("the final trim releases a piece that exactly fills the usable area", () => {
  const result = optimize([
    { id: 1, name: "A", width: 100, height: 50, qty: 1, color: "#999", rotation: "locked" },
  ], 101, 51, 0.3, 0.5);
  assert.equal(result.sheets[0].cuts.length, 4);
  assert.deepEqual(result.sheets[0].cuts[3].releasedPieceCodes, ["A1"]);
  assert.equal(result.sheets[0].alreadyFreePieceCodes.length, 0);
  assert.equal(new Set(result.sheets[0].cuts.map((cut) => cut.regionId)).size, 4);
});

test("trim and production regions use distinct namespaces", () => {
  const result = optimize([
    { id: 1, name: "A", width: 40, height: 20, qty: 3, color: "#999", rotation: "locked" },
  ], 101, 51, 0.3, 0.5);
  const trimRegions = result.sheets[0].cuts.filter((cut) => cut.kind === "trim").map((cut) => cut.regionId);
  const productionRegions = result.sheets[0].cuts.filter((cut) => cut.kind === "production").map((cut) => cut.regionId);
  assert.ok(trimRegions.every((region) => region === "CHAPA" || region.startsWith("T")));
  assert.ok(productionRegions.every((region) => region === "ÁREA ÚTIL" || region.startsWith("P")));
  assert.equal(new Set([...trimRegions, ...productionRegions]).size, trimRegions.length + productionRegions.length);
});
