#!/usr/bin/env node
// Renders a Markdown file (with LaTeX math + mixed FR/AR text) to a
// self-contained HTML that renders math via KaTeX, then optionally to PDF
// via headless Chrome.
//
//   node render.mjs                      -> builds the .html next to the .md
//   node render.mjs --pdf                -> also prints a .pdf via Chrome
//   node render.mjs path/to/file.md      -> pick a different source file
//
// No npm install needed: KaTeX + marked load from a CDN (internet required
// the first time you open the HTML / run the PDF step).

import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const wantPdf = args.includes("--pdf");
const srcArg = args.find((a) => a.endsWith(".md"));
const mdPath = resolve(srcArg ? srcArg : join(here, "Serie-Temporelle-Corrige.md"));

if (!existsSync(mdPath)) {
  console.error(`✗ Source markdown not found: ${mdPath}`);
  process.exit(1);
}

const md = readFileSync(mdPath, "utf8");
const b64 = Buffer.from(md, "utf8").toString("base64");
const title = basename(mdPath, ".md");
const htmlPath = mdPath.replace(/\.md$/, ".html");
const pdfPath = mdPath.replace(/\.md$/, ".pdf");

const html = `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/katex.min.css">
<style>
  :root { --ink:#1a1a1a; --muted:#555; --line:#e2e2e2; --accent:#2563eb; --bg-quote:#f6f8fa; }
  * { box-sizing: border-box; }
  body {
    font-family: "Charter", "Georgia", "Times New Roman", serif;
    max-width: 820px; margin: 0 auto; padding: 48px 40px 80px;
    color: var(--ink); line-height: 1.65; font-size: 17px;
  }
  /* Auto bidi: Arabic-leading paragraphs render RTL, French LTR — per paragraph. */
  p, li, td, th, blockquote { unicode-bidi: plaintext; }
  h1 { font-size: 2em; border-bottom: 3px solid var(--ink); padding-bottom: .3em; margin-top: 0; }
  h2 { font-size: 1.5em; margin-top: 2em; border-bottom: 1px solid var(--line); padding-bottom: .2em; }
  h3 { font-size: 1.2em; margin-top: 1.6em; }
  a { color: var(--accent); }
  code { background: #f0f0f0; padding: .1em .35em; border-radius: 4px; font-size: .9em; }
  blockquote {
    border-left: 4px solid var(--accent); background: var(--bg-quote);
    margin: 1em 0; padding: .6em 1.1em; border-radius: 0 6px 6px 0;
  }
  blockquote blockquote { border-left-color: #f59e0b; background: #fffdf5; }
  table { border-collapse: collapse; width: 100%; margin: 1.2em 0; font-size: .95em; }
  th, td { border: 1px solid var(--line); padding: .5em .8em; text-align: center; }
  th { background: #f0f4ff; }
  tr:nth-child(even) td { background: #fafafa; }
  hr { border: none; border-top: 1px solid var(--line); margin: 2.4em 0; }
  .katex { font-size: 1.05em; }
  .katex-display { margin: 1em 0; overflow-x: auto; overflow-y: hidden; }
  /* Arabic gets a proper face + a touch more line height */
  :lang(ar) { font-family: "Geeza Pro", "Noto Naskh Arabic", "Arial", serif; }
  @media print {
    body { padding: 0; max-width: none; font-size: 12pt; }
    h2, h3 { page-break-after: avoid; }
    table, blockquote, .katex-display { page-break-inside: avoid; }
    a { color: var(--ink); text-decoration: none; }
  }
</style>
</head>
<body>
<div id="content">Rendering…</div>
<script id="md-src" type="application/octet-stream">${b64}</script>
<script type="module">
  import { marked } from "https://esm.sh/marked@12";
  import markedKatex from "https://esm.sh/marked-katex-extension@5?deps=katex@0.16.11,marked@12";

  // Decode the base64-embedded markdown (UTF-8 safe: handles Arabic + backslashes).
  const b64 = document.getElementById("md-src").textContent.trim();
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const source = new TextDecoder("utf-8").decode(bytes);

  marked.use(markedKatex({ throwOnError: false, nonStandard: true }));
  marked.setOptions({ gfm: true });

  const el = document.getElementById("content");
  el.innerHTML = marked.parse(source);

  // Tag Arabic-heavy text nodes so :lang(ar) styling applies.
  const arabic = /[\\u0600-\\u06FF]/;
  el.querySelectorAll("p, li, blockquote, td, th, strong, em").forEach((n) => {
    if (arabic.test(n.textContent)) n.setAttribute("lang", "ar");
  });

  document.title = ${JSON.stringify(title)};
  window.__RENDER_DONE__ = true; // signal for headless print
</script>
</body>
</html>
`;

writeFileSync(htmlPath, html, "utf8");
console.log(`✓ HTML written: ${htmlPath}`);

if (!wantPdf) {
  console.log(`\nNext:\n  • Open it in Chrome and press ⌘P → "Save as PDF"  (most reliable)\n  • Or run:  node ${basename(process.argv[1])} --pdf`);
  process.exit(0);
}

// --- PDF via headless Chrome -------------------------------------------------
const chrome =
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
if (!existsSync(chrome)) {
  console.error(`✗ Chrome not found at ${chrome} — open the HTML and ⌘P instead.`);
  process.exit(1);
}

console.log("… printing PDF via headless Chrome (needs internet for KaTeX)");
const res = spawnSync(
  chrome,
  [
    "--headless=new",
    "--disable-gpu",
    "--no-pdf-header-footer",
    "--virtual-time-budget=20000",
    `--print-to-pdf=${pdfPath}`,
    `file://${htmlPath}`,
  ],
  { stdio: "inherit" }
);

if (res.status === 0 && existsSync(pdfPath)) {
  console.log(`✓ PDF written: ${pdfPath}`);
} else {
  console.error("✗ Chrome print failed — open the HTML and ⌘P → Save as PDF.");
  process.exit(1);
}
