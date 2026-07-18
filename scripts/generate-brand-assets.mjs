import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import sharp from "sharp";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const publicDir = join(root, "public");
const logo = await readFile(join(publicDir, "logo-mark.svg"));

await Promise.all([
  sharp(logo).resize(32, 32).png().toFile(join(publicDir, "favicon-32.png")),
  sharp(logo).resize(180, 180).png().toFile(join(publicDir, "apple-touch-icon.png")),
  sharp(logo).resize(192, 192).png().toFile(join(publicDir, "icon-192.png")),
  sharp(logo).resize(512, 512).png().toFile(join(publicDir, "icon-512.png")),
]);

const logoData = `data:image/svg+xml;base64,${logo.toString("base64")}`;
const socialCard = `
<svg width="1200" height="630" viewBox="0 0 1200 630" xmlns="http://www.w3.org/2000/svg">
  <rect width="1200" height="630" fill="#F4F3EF"/>
  <path d="M0 0H1200V14H0Z" fill="#78B38D"/>
  <path d="M78 533H548" stroke="#B9793F" stroke-width="3"/>
  <image href="${logoData}" x="78" y="76" width="104" height="104"/>
  <text x="208" y="125" fill="#172126" font-family="Arial, sans-serif" font-size="42" font-weight="800">RendeChapa</text>
  <text x="208" y="159" fill="#66716D" font-family="Arial, sans-serif" font-size="19">Planejamento de corte profissional</text>
  <text x="78" y="272" fill="#172126" font-family="Arial, sans-serif" font-size="55" font-weight="760">Aproveite melhor</text>
  <text x="78" y="338" fill="#172126" font-family="Arial, sans-serif" font-size="55" font-weight="760">cada chapa.</text>
  <text x="78" y="402" fill="#52615B" font-family="Arial, sans-serif" font-size="22">Encaixe, rotação, perda da serra e projeto técnico.</text>
  <rect x="78" y="448" width="255" height="58" rx="8" fill="#255D4D"/>
  <text x="103" y="485" fill="#FFFFFF" font-family="Arial, sans-serif" font-size="21" font-weight="700">R$ 49,90 · 30 dias</text>
  <rect x="646" y="76" width="476" height="478" rx="14" fill="#FFFFFF" stroke="#CBD1CE" stroke-width="2"/>
  <text x="680" y="116" fill="#69756F" font-family="Arial, sans-serif" font-size="13" font-weight="700" letter-spacing="1.5">PLANO VALIDADO · 275 × 185 CM</text>
  <rect x="680" y="145" width="408" height="274" fill="#E5D6B4" stroke="#263C34" stroke-width="3"/>
  <rect x="682" y="147" width="103" height="96" fill="#AFD0C4" stroke="#315A4C"/>
  <rect x="787" y="147" width="103" height="96" fill="#AFD0C4" stroke="#315A4C"/>
  <rect x="682" y="245" width="148" height="67" fill="#E2B76F" stroke="#6E5530"/>
  <rect x="832" y="245" width="52" height="103" fill="#C9AAA3" stroke="#704C47"/>
  <rect x="682" y="314" width="103" height="52" fill="#C9AAA3" stroke="#704C47"/>
  <g fill="#21372F" font-family="Arial, sans-serif" font-size="13" font-weight="700" text-anchor="middle">
    <text x="733" y="190">A1</text><text x="838" y="190">A2</text><text x="756" y="275">B1</text><text x="858" y="294">C1</text><text x="733" y="344">C2</text>
  </g>
  <g fill="#4D5C56" font-family="Arial, sans-serif" font-size="11" text-anchor="middle">
    <text x="733" y="208">70 × 65</text><text x="838" y="208">70 × 65</text><text x="756" y="293">100 × 45</text><text x="858" y="312">35 × 70</text><text x="733" y="360">35 × 70</text>
  </g>
  <circle cx="686" cy="466" r="6" fill="#2E8263"/>
  <text x="704" y="471" fill="#35443E" font-family="Arial, sans-serif" font-size="15" font-weight="700">Geometria conferida</text>
  <text x="680" y="512" fill="#6D7974" font-family="Arial, sans-serif" font-size="14">Pronto para levar o plano à produção.</text>
</svg>`;

await sharp(Buffer.from(socialCard)).png().toFile(join(publicDir, "og.png"));
