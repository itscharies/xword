// Generate public/og.png — the social-share preview image (1200x630).
// The site's mark beside the masthead. Downloads the site's two fonts so
// the text matches, then renders the SVG to PNG. Run: npm run og
import { Resvg } from "@resvg/resvg-js";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brandMarkSvg } from "../src/lib/brandMark.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));

const W = 1200;
const H = 630;

/** Fetch a Google font's .ttf files (a bare UA makes Google serve ttf, which
 * resvg can read — unlike woff2). Returns local file paths. */
async function loadFont(cssUrl: string, prefix: string): Promise<string[]> {
  const css = await fetch(cssUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
  }).then((r) => r.text());
  const urls = [...css.matchAll(/url\((https:\/\/[^)]+\.ttf)\)/g)].map((m) => m[1]);
  const dir = mkdtempSync(join(tmpdir(), prefix));
  const files: string[] = [];
  for (let i = 0; i < urls.length; i++) {
    const ab = await fetch(urls[i]).then((r) => r.arrayBuffer());
    const p = join(dir, `${prefix}${i}.ttf`);
    writeFileSync(p, new Uint8Array(ab));
    files.push(p);
  }
  return files;
}

// Theme colours (match the app's dark theme).
const BG = "#242424";
const SHADOW = "#000000"; // harsh offset shadow
const INK = "#f2f2f2";
const SH = 14; // shadow offset

// ---- the site's mark (the app icon), vertically centred, on its shadow ----
const MARK = 340;
const ox = 96;
const oy = (H - MARK) / 2;
const mark = `
  <rect x="${ox + SH}" y="${oy + SH}" width="${MARK}" height="${MARK}" fill="${SHADOW}"/>
  ${brandMarkSvg().replace("<svg ", `<svg x="${ox}" y="${oy}" width="${MARK}" height="${MARK}" `)}
`;

// ---- text block: the masthead as on the home page (blackletter, outlined
//      in black with a hard drop shadow) + tagline, centred as a group. ----
const tx = ox + MARK + 72;
const BRAND = "Manufacturing Consent";
const BODY = "Figtree";
type Line = {
  t: string;
  size: number;
  font: string;
  fill: string;
  weight?: number;
  brand?: boolean;
  gap: number;
};
const lines: Line[] = [
  { t: "The Daily Grid", size: 104, font: BRAND, fill: INK, brand: true, gap: 36 },
  { t: "Daily crosswords —", size: 32, font: BODY, fill: "#e6e6e6", weight: 500, gap: 6 },
  { t: "every paper, one place", size: 32, font: BODY, fill: "#e6e6e6", weight: 500, gap: 30 },
  { t: "itscharies.github.io/xword", size: 26, font: BODY, fill: "#9a9a9a", weight: 600, gap: 0 },
];
const totalH = lines.reduce((s, l) => s + l.size + l.gap, 0) - lines[lines.length - 1].gap;
let top = H / 2 - totalH / 2;
let text = "";
for (const l of lines) {
  const baseline = top + l.size * 0.78;
  const w = l.weight ? ` font-weight="${l.weight}"` : "";
  if (l.brand) {
    // Back to front: the shadow (outlined, so it's as fat as the letter it
    // sits behind), the black outline, then the white letters.
    const at = (dx: number, dy: number, paint: string) =>
      `<text x="${tx + dx}" y="${baseline + dy}" font-family="${l.font}" font-size="${l.size}" ${paint}>${l.t}</text>`;
    const outline = `fill="${SHADOW}" stroke="${SHADOW}" stroke-width="12" stroke-linejoin="round"`;
    text += at(7, 7, outline) + at(0, 0, outline) + at(0, 0, `fill="${l.fill}"`);
  } else {
    text += `<text x="${tx}" y="${baseline}" font-family="${l.font}" font-size="${l.size}"${w} fill="${l.fill}">${l.t}</text>`;
  }
  top += l.size + l.gap;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <rect width="${W}" height="${H}" fill="${BG}"/>
  ${mark}
  ${text}
</svg>`;

const body = await loadFont(
  "https://fonts.googleapis.com/css2?family=Figtree:wght@500;600&display=swap",
  "figtree-",
);
const brand = await loadFont(
  "https://fonts.googleapis.com/css2?family=Manufacturing+Consent&display=swap",
  "mc-",
);
const fontFiles = [...body, ...brand];
const png = new Resvg(svg, {
  fitTo: { mode: "width", value: W },
  font: { loadSystemFonts: false, fontFiles, defaultFontFamily: BODY },
})
  .render()
  .asPng();

const out = join(__dirname, "..", "public", "og.png");
writeFileSync(out, png);
console.log(`Wrote ${out} (${png.length} bytes) with ${fontFiles.length} font file(s)`);
