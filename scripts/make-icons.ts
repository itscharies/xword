// Generate the static icon files from the site's mark (src/lib/brandMark.ts,
// the avatar-style tile with the masthead "D"): the PNG app icons (iOS home
// screen needs a PNG apple-touch-icon; Android/PWA need 192/512) and the
// fallback favicon.svg, in the default yellow accent. The live favicon is
// repainted in the reader's accent by lib/theme.ts from the same builder.
// The art is full-bleed and its centre tile sits well inside Android's
// maskable safe zone, so the crop only trims the outer ring.
// Run: npm run icons
import { Resvg } from "@resvg/resvg-js";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { brandMarkSvg } from "../src/lib/brandMark.ts";

const __dirname = dirname(fileURLToPath(import.meta.url));
const pub = (n: string) => join(__dirname, "..", "public", n);

const svg = brandMarkSvg();
writeFileSync(pub("favicon.svg"), svg + "\n");
console.log("wrote favicon.svg");

const targets: Array<[number, string]> = [
  [192, "icon-192.png"],
  [512, "icon-512.png"],
  [180, "apple-touch-icon.png"],
];
for (const [size, name] of targets) {
  const png = new Resvg(svg, { fitTo: { mode: "width", value: size } })
    .render()
    .asPng();
  writeFileSync(pub(name), png);
  console.log(`wrote ${name} (${png.length} bytes)`);
}
