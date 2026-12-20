// Checks WCAG 2.1 AA contrast for every foreground/background pairing the UI uses, in every theme and mode.
// Reads src/styles/themes.css (+ any src/styles/theme-*.css). Run: npm run check:contrast
//
// Text needs 4.5:1 (normal size). Control boundaries and the focus ring need 3:1 (WCAG 1.4.11).
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const dir = fileURLToPath(new URL("../src/styles/", import.meta.url));
const files = readdirSync(dir).filter((f) => f === "themes.css" || /^theme-.*\.css$/.test(f));

// [foreground, background, minimum ratio, what it is]
const PAIRS = [
  ...["canvas", "surface", "sunken", "selected"].flatMap((bg) => [
    ["fg", bg, 4.5, "body text"],
    ["fg-muted", bg, 4.5, "secondary text"],
  ]),
  ...["canvas", "surface", "sunken"].map((bg) => ["primary", bg, 4.5, "links"]),
  ...["canvas", "surface"].map((bg) => ["highlight", bg, 4.5, "highlight text"]),
  ["on-primary", "primary", 4.5, "primary button text"],
  ["on-primary", "primary-hover", 4.5, "primary button text (hover)"],
  ...["positive", "caution", "critical", "neutral", "info"].flatMap((s) => [
    [`${s}-fg`, `${s}-soft`, 4.5, `${s} tag text`],
    [`${s}-fg`, "surface", 4.5, `${s} text on a card`],
    [`${s}-fg`, "sunken", 4.5, `${s} text on a well`],
  ]),
  ...[1, 2, 3, 4, 5].map((n) => ["on-doc", `doc-${n}`, 4.5, `rulebook badge ${n}`]),
  ...["canvas", "surface"].flatMap((bg) => [
    ["line-strong", bg, 3, "input / checkbox border"],
    ["focus", bg, 3, "focus ring"],
    ["primary", bg, 3, "button boundary"],
  ]),
];

const hex = (h) => {
  const n = h.replace("#", "");
  const f = n.length === 3 ? n.split("").map((c) => c + c).join("") : n;
  return [0, 2, 4].map((i) => parseInt(f.slice(i, i + 2), 16) / 255);
};
const lum = (h) =>
  hex(h)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
const ratio = (a, b) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

let failures = 0;
for (const file of files) {
  const css = readFileSync(dir + file, "utf8");
  // each theme block: a selector list ending in .theme-<name> { ... --token: light-dark(#a, #b); ... }
  for (const m of css.matchAll(/([^{}]*\.theme-([\w-]+))\s*\{([^}]*)\}/g)) {
    const name = m[2];
    const tokens = {};
    for (const t of m[3].matchAll(/--([\w-]+):\s*light-dark\(\s*(#[0-9a-fA-F]{3,6})\s*,\s*(#[0-9a-fA-F]{3,6})\s*\)/g))
      tokens[t[1]] = { light: t[2], dark: t[3] };
    for (const mode of ["light", "dark"]) {
      const rows = [];
      for (const [fg, bg, min, what] of PAIRS) {
        if (!tokens[fg] || !tokens[bg]) {
          rows.push(`  MISSING  --${!tokens[fg] ? fg : bg} (${what})`);
          failures++;
          continue;
        }
        const r = ratio(tokens[fg][mode], tokens[bg][mode]);
        if (r < min) {
          failures++;
          rows.push(`  FAIL ${r.toFixed(2).padStart(5)}:1 < ${min}  ${fg} on ${bg}  (${what})`);
        } else if (process.argv.includes("--all")) {
          rows.push(`  ok   ${r.toFixed(2).padStart(5)}:1        ${fg} on ${bg}`);
        }
      }
      console.log(`theme-${name} / ${mode}: ${PAIRS.length} pairs, ${rows.filter((r) => !r.includes(" ok ")).length} failing`);
      rows.forEach((r) => console.log(r));
    }
  }
}
if (failures) {
  console.error(`\n${failures} pairing(s) below WCAG AA.`);
  process.exit(1);
}
console.log("\nAll pairings meet WCAG AA.");
